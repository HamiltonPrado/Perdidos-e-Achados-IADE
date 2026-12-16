<?php

declare(strict_types=1);

// Entrega com o código de levantamento que o aluno recebeu depois de a reclamação ser aprovada
// (POST /api/admin/collection-requests/{codigo}/confirm).
trait DevolucaoPorCodigo
{
    // Duas entregas ao mesmo tempo podem bloquear-se uma à outra; nesse caso repete até 3 vezes.
    private const TENTATIVAS = 3;

    public function confirmarPorCodigo(string $codigo): void
    {
        $admin = exigirAdministrador($this->pdo);
        exigirCsrf();

        header('Cache-Control: private, no-store');

        $codigo = PedidoLevantamento::normalizarCodigo($codigo)
            ?? responderErro('Indica um código válido de 8 caracteres.', 422);

        // Primeiro, sem bloquear, só para saber que artigos bloquear e por que ordem.
        $referencia = $this->pedidosLevantamento->procurarValidoPorCodigo($codigo)
            ?? responderErro('Código inválido, expirado ou indisponível.', 409);

        $achadoId = (int) $referencia['item_achado_id'];
        $perdidoId = inteiroOuNulo($referencia['item_perdido_id']);

        for ($tentativa = 1; $tentativa <= self::TENTATIVAS; $tentativa++) {
            try {
                $this->pdo->beginTransaction();

                $resposta = $this->entregarComCodigo((int) $admin['id'], $codigo, $achadoId, $perdidoId);

                $this->pdo->commit();

                responderJson($resposta, 201);
            } catch (Throwable $erro) {
                if (eConflitoDeConcorrencia($erro) && $tentativa < self::TENTATIVAS) {
                    cancelarTransacao($this->pdo);
                    continue;
                }

                $mensagem = 'Já existe uma entrega ou ocorreu um conflito. Atualiza os dados.';

                falhaNaTransacao($this->pdo, $erro, mensagensDeConflito($mensagem) + [
                    BD_DUPLICADO => [$mensagem, 409],
                ]);
            }
        }
    }

    // Dentro da transação: bloqueia os artigos, volta a confirmar o código (pode ter mudado entre
    // a primeira leitura e o bloqueio), gasta-o e conclui a entrega. Devolve a resposta da API.
    private function entregarComCodigo(int $adminId, string $codigo, int $achadoId, ?int $perdidoId): array
    {
        $this->bloquearArtigos($achadoId, $perdidoId);

        $pedido = $this->pedidosLevantamento->procurarValidoPorCodigo($codigo, true);

        if (
            $pedido === null
            || (int) $pedido['item_achado_id'] !== $achadoId
            || inteiroOuNulo($pedido['item_perdido_id']) !== $perdidoId
        ) {
            throw new DomainException('O código ou os artigos já não estão disponíveis.', 409);
        }

        $pedidoId = (int) $pedido['id'];
        $recebedorId = (int) $pedido['user_id'];

        if (!$this->pedidosLevantamento->marcarUtilizado($pedidoId)) {
            throw new DomainException('O código expirou ou já foi utilizado.', 409);
        }

        $devolucaoId = $this->concluirEntrega($adminId, [
            'match_id' => inteiroOuNulo($pedido['match_id']),
            'item_perdido_id' => $perdidoId,
            'item_achado_id' => $achadoId,
            'recebido_por' => $recebedorId,
            'ponto_recolha_id' => (int) $pedido['ponto_recolha_id'],
        ], $pedidoId);

        // O código nunca vai para o registo: só o id do pedido a que pertence.
        registarAuditoria($this->pdo, 'entrega_por_codigo', $adminId, 'artigo', $achadoId, [
            'devolucao_id' => $devolucaoId,
            'pedido_id' => $pedidoId,
            'recebido_por' => $recebedorId,
        ]);

        return [
            'estado' => 'ok',
            'mensagem' => 'Entrega confirmada.',
            'pedido' => [
                'id' => $pedidoId,
                'estado' => 'utilizado',
            ],
            'devolucao' => [
                'id' => $devolucaoId,
                'item_achado_id' => $achadoId,
                'item_perdido_id' => $perdidoId,
                'recebido_por' => $recebedorId,
            ],
        ];
    }
}
