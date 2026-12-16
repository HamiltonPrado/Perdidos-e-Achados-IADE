<?php

declare(strict_types=1);

// Códigos de levantamento: depois de a reclamação ser aprovada, o aluno pede um código e
// mostra-o na receção; a equipa consulta-o antes de entregar o objeto.
class PedidoLevantamentoController
{
    private PDO $pdo;
    private PedidoLevantamento $pedidos;
    private Item $artigos;
    private Reclamacao $reclamacoes;

    public function __construct(PDO $pdo)
    {
        $this->pdo = $pdo;
        $this->pedidos = new PedidoLevantamento($pdo);
        $this->artigos = new Item($pdo);
        $this->reclamacoes = new Reclamacao($pdo);
    }

    // Permite à equipa consultar um código antes da entrega presencial.
    public function consultar(string $codigo): void
    {
        exigirAdministrador($this->pdo);

        header('Cache-Control: private, no-store');

        $codigo = PedidoLevantamento::normalizarCodigo($codigo)
            ?? responderErro('Indica um código válido de 8 caracteres.', 422);

        $pedido = $this->pedidos->procurarValidoPorCodigo($codigo)
            ?? responderErro('Código inválido, expirado ou indisponível.', 404);

        responderJson([
            'estado' => 'ok',
            'pedido' => [
                'id' => (int) $pedido['id'],
                'reclamacao_id' => (int) $pedido['reclamacao_id'],
                'codigo' => $codigo,
                'estado' => $pedido['estado'],
                'expira_em' => $pedido['expira_em'],
                'aluno' => [
                    'id' => (int) $pedido['user_id'],
                    'nome' => $pedido['aluno_nome'],
                    'email' => $pedido['aluno_email'],
                ],
                'achado' => [
                    'id' => (int) $pedido['item_achado_id'],
                    'titulo' => $pedido['achado_titulo'],
                ],
                'perdido' => $pedido['item_perdido_id'] === null ? null : [
                    'id' => (int) $pedido['item_perdido_id'],
                    'titulo' => $pedido['perdido_titulo'],
                ],
                'ponto_recolha' => [
                    'id' => (int) $pedido['ponto_recolha_id'],
                    'nome' => $pedido['ponto_recolha'],
                ],
            ],
        ]);
    }

    // Emite um código novo para uma reclamação aprovada. O código só é guardado como hash, por
    // isso não pode ser mostrado outra vez: cada pedido gera um novo e o anterior deixa de valer.
    public function criarPorReclamacao(int $reclamacaoId): void
    {
        $utilizador = exigirAutenticacao($this->pdo);
        exigirCsrf();

        header('Cache-Control: private, no-store');

        $alunoId = (int) $utilizador['id'];

        $referencia = $this->reclamacoes->procurarPorId($reclamacaoId);

        if ($referencia === null || (int) $referencia['user_id'] !== $alunoId) {
            responderErro('Reclamação não encontrada.', 404);
        }

        $achadoId = (int) $referencia['item_achado_id'];
        $perdidoId = inteiroOuNulo($referencia['item_perdido_id']);

        try {
            $this->pdo->beginTransaction();

            $reclamacao = $this->bloquearReclamacaoAprovada($reclamacaoId, $alunoId, $achadoId, $perdidoId);

            [$codigo, $codigoHttp] = $this->emitirCodigo(
                $alunoId,
                $achadoId,
                $reclamacaoId,
                $perdidoId,
                inteiroOuNulo($reclamacao['match_id'])
            );

            // Antes de devolver o código, confirma que a reclamação continua aprovada,
            // o objeto não mudou e os dados associados ao levantamento ainda são válidos.
            $pedido = $this->pedidos->procurarValidoPorCodigo($codigo, true);

            if ($pedido === null) {
                throw new DomainException(
                    'O objeto ou a reclamação já não estão disponíveis para levantamento.',
                    409
                );
            }

            $this->pdo->commit();
        } catch (Throwable $erro) {
            falhaNaTransacao($this->pdo, $erro, mensagensDeConflito('Ocorreu um conflito. Tenta novamente.') + [
                BD_DUPLICADO => ['Ocorreu um conflito. Tenta novamente.', 409],
            ]);
        }

        responderJson([
            'estado' => 'ok',
            'mensagem' => 'Código de levantamento disponível.',
            'pedido' => [
                'id' => (int) $pedido['id'],
                'reclamacao_id' => $reclamacaoId,
                'codigo' => $codigo,
                'estado' => $pedido['estado'],
                'expira_em' => $pedido['expira_em'],
                'item_achado_id' => $achadoId,
                'item_perdido_id' => $perdidoId,
                'ponto_recolha_id' => (int) $pedido['ponto_recolha_id'],
            ],
        ], $codigoHttp);
    }

    // Dentro da transação: bloqueia os artigos e a reclamação, e confirma que esta é do aluno,
    // continua ligada aos mesmos artigos e está aprovada. Devolve a reclamação.
    private function bloquearReclamacaoAprovada(int $id, int $alunoId, int $achadoId, ?int $perdidoId): array
    {
        $ids = $perdidoId === null ? [$achadoId] : [$achadoId, $perdidoId];
        $this->artigos->bloquearPorOrdem($ids, 'O objeto já não está disponível.', 409);

        $reclamacao = $this->reclamacoes->procurarPorId($id, true);

        if ($reclamacao === null || (int) $reclamacao['user_id'] !== $alunoId) {
            throw new DomainException('Reclamação não encontrada.', 404);
        }

        if (
            (int) $reclamacao['item_achado_id'] !== $achadoId
            || inteiroOuNulo($reclamacao['item_perdido_id']) !== $perdidoId
        ) {
            throw new DomainException('A reclamação foi alterada. Atualiza os dados.', 409);
        }

        if ($reclamacao['estado'] !== 'aprovada') {
            throw new DomainException('O código só está disponível após a aprovação da equipa.', 409);
        }

        return $reclamacao;
    }

    // Cria o pedido de levantamento (201) ou renova o que já existia com um código novo (200).
    // Devolve [código, código HTTP].
    private function emitirCodigo(int $alunoId, int $achadoId, int $reclamacaoId, ?int $perdidoId, ?int $matchId): array
    {
        $existente = $this->pedidos->procurarPorAlunoEAchado($alunoId, $achadoId);

        if ($existente !== null && $existente['estado'] === 'utilizado') {
            throw new DomainException('Este pedido de levantamento já foi utilizado.', 409);
        }

        $codigo = $this->pedidos->gerarCodigo();

        if ($existente === null) {
            $this->pedidos->criar($alunoId, $achadoId, $codigo, $reclamacaoId, $perdidoId, $matchId);

            return [$codigo, 201];
        }

        if (!$this->pedidos->renovar((int) $existente['id'], $codigo, $reclamacaoId, $perdidoId, $matchId)) {
            throw new DomainException('Não foi possível renovar o código.', 409);
        }

        return [$codigo, 200];
    }
}
