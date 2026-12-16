<?php

declare(strict_types=1);

// Entrega ao balcão sem código: a equipa procura o aluno e confirma a entrega
// (POST /api/admin/items/{id}/return).
trait DevolucaoManual
{
    public function criar(int $achadoId): void
    {
        $admin = exigirAdministrador($this->pdo);
        exigirCsrf();

        $dados = DevolucaoValidator::lerDados();
        $recebedorId = $dados['recebido_por'];
        $perdidoId = $dados['item_perdido_id'];
        $matchId = $dados['match_id'];

        $recebedor = $this->utilizadores->procurarPorId($recebedorId);

        if ($recebedor === null || (int) $recebedor['ativo'] !== 1) {
            responderErro('A pessoa indicada não existe ou está inativa.', 422);
        }

        try {
            $this->pdo->beginTransaction();

            $artigos = $this->bloquearArtigos($achadoId, $perdidoId);
            $achado = $artigos[$achadoId];

            $this->validarAchadoParaEntrega($achado);

            if ($perdidoId !== null) {
                $this->validarPerdidoDoRecebedor($artigos[$perdidoId], $recebedorId);
            }

            if ($matchId !== null) {
                $this->validarCorrespondencia($matchId, $perdidoId, $achadoId);
            }

            // O ponto de recolha e a conta da equipa vêm do servidor, nunca do pedido.
            $devolucaoId = $this->concluirEntrega((int) $admin['id'], [
                'match_id' => $matchId,
                'item_perdido_id' => $perdidoId,
                'item_achado_id' => $achadoId,
                'recebido_por' => $recebedorId,
                'ponto_recolha_id' => (int) $achado['ponto_recolha_id'],
            ]);

            registarAuditoria($this->pdo, 'entrega_manual', (int) $admin['id'], 'artigo', $achadoId, [
                'devolucao_id' => $devolucaoId,
                'recebido_por' => $recebedorId,
            ]);

            $this->pdo->commit();
        } catch (Throwable $erro) {
            falhaNaTransacao($this->pdo, $erro, [
                BD_DUPLICADO => ['Já existe uma devolução associada a um dos artigos ou à correspondência.', 409],
                BD_ASSOCIACAO_INVALIDA => ['Uma das associações da devolução deixou de ser válida. Atualiza os dados.', 422],
            ]);
        }

        responderJson([
            'estado' => 'ok',
            'mensagem' => 'Devolução registada.',
            'devolucao' => [
                'id' => $devolucaoId,
                'item_achado_id' => $achadoId,
                'item_perdido_id' => $perdidoId,
                'recebido_por' => $recebedorId,
            ],
        ], 201);
    }

    // O artigo do URL tem de ser um achado ativo, já entregue na receção.
    // Cada condição tem a sua mensagem, para a equipa perceber o que falta.
    private function validarAchadoParaEntrega(array $achado): void
    {
        if ($achado['tipo'] !== 'found') {
            throw new DomainException('O artigo indicado deve ser um objeto achado.', 422);
        }

        if ($achado['estado'] !== 'ativo') {
            throw new DomainException('Só é possível devolver um objeto achado ativo.', 409);
        }

        if ($achado['estado_recepcao'] !== 'na_recepcao') {
            throw new DomainException('O objeto ainda não foi entregue na receção.', 409);
        }

        if ($achado['ponto_recolha_id'] === null) {
            throw new DomainException('O achado não tem um ponto de recolha definido.', 409);
        }
    }

    // Se a entrega resolve também a procura do aluno, essa procura tem de ser dele e estar ativa.
    private function validarPerdidoDoRecebedor(array $perdido, int $recebedorId): void
    {
        if ($perdido['tipo'] !== 'lost') {
            throw new DomainException('O artigo perdido indicado não é do tipo perdido.', 422);
        }

        if ((int) $perdido['user_id'] !== $recebedorId) {
            throw new DomainException('O perdido não pertence à pessoa que recebe o objeto.', 422);
        }

        if ($perdido['estado'] !== 'ativo') {
            throw new DomainException('O objeto perdido associado deve estar ativo.', 409);
        }
    }

    // A sugestão da IA indicada tem de ligar exatamente este perdido a este achado e continuar válida.
    private function validarCorrespondencia(int $matchId, ?int $perdidoId, int $achadoId): void
    {
        $correspondencia = $this->correspondencias->procurarParaAtualizacao($matchId);

        if ($correspondencia === null) {
            throw new DomainException('Correspondência não encontrada.', 404);
        }

        if (
            (int) $correspondencia['item_id'] !== $perdidoId
            || (int) $correspondencia['matched_item_id'] !== $achadoId
        ) {
            throw new DomainException('A correspondência não pertence aos artigos indicados.', 422);
        }

        if ($correspondencia['estado'] !== 'sugerido') {
            throw new DomainException('A correspondência já não está disponível.', 409);
        }
    }
}
