<?php

declare(strict_types=1);

// A equipa aprova ou recusa uma reclamação pendente (PATCH /api/admin/claims/{id}).
trait ReclamacaoDecisao
{
    public function decidir(int $id): void
    {
        $admin = exigirAdministrador($this->pdo);
        exigirCsrf();

        $dados = DecisaoReclamacaoValidator::lerDados();
        $aprovar = $dados['estado'] === 'aprovada';

        $referencia = $this->reclamacoes->procurarPorId($id)
            ?? responderErro('Reclamação não encontrada.', 404);

        $achadoId = (int) $referencia['item_achado_id'];
        $perdidoId = inteiroOuNulo($referencia['item_perdido_id']);

        try {
            $this->pdo->beginTransaction();

            [$reclamacao, $artigos] = $this->bloquearReclamacao($id, $achadoId, $perdidoId);

            if ($reclamacao['estado'] !== 'pendente') {
                throw new DomainException('Só é possível decidir reclamações pendentes.', 409);
            }

            if ($aprovar) {
                $this->validarAprovacao($reclamacao, $artigos[$achadoId], $perdidoId === null ? null : $artigos[$perdidoId]);
            }

            if (!$this->reclamacoes->decidir($id, (int) $admin['id'], $dados)) {
                throw new DomainException('Não foi possível guardar a decisão.', 409);
            }

            // Notificação para o aluno, na mesma transação da decisão.
            $this->notificacoes->criarDePedido($id, $aprovar ? 'pedido_aprovado' : 'pedido_recusado');

            registarAuditoria($this->pdo, $aprovar ? 'reclamacao_aprovada' : 'reclamacao_recusada', (int) $admin['id'], 'reclamacao', $id, ['achado_id' => $achadoId]);

            $this->pdo->commit();
        } catch (Throwable $erro) {
            falhaNaTransacao($this->pdo, $erro, mensagensDeConflito());
        }

        responderJson([
            'estado' => 'ok',
            'mensagem' => $aprovar ? 'Reclamação aprovada.' : 'Reclamação recusada.',
            'reclamacao' => [
                'id' => $id,
                'item_achado_id' => $achadoId,
                'estado' => $dados['estado'],
                'motivo_decisao' => $dados['motivo_decisao'],
                'decidido_por' => (int) $admin['id'],
            ],
        ]);
    }

    // Só se aprova se o objeto continua na receção tal como o aluno o viu (mesma versão e mesma
    // pergunta), a procura associada continua válida e ninguém mais tem o objeto aprovado.
    private function validarAprovacao(array $reclamacao, array $achado, ?array $perdido): void
    {
        if (!Item::achadoNaRececao($achado)) {
            throw new DomainException('O achado já não está disponível.', 409);
        }

        if (
            (int) $achado['versao'] !== (int) $reclamacao['versao_item']
            || $achado['pergunta_secreta'] !== $reclamacao['pergunta_secreta']
        ) {
            throw new DomainException('A versão do objeto já não corresponde à reclamação.', 409);
        }

        if (
            $perdido !== null
            && (
                $perdido['tipo'] !== 'lost'
                || $perdido['estado'] !== 'ativo'
                || (int) $perdido['user_id'] !== (int) $reclamacao['user_id']
            )
        ) {
            throw new DomainException('O perdido associado já não é válido.', 409);
        }

        if ($this->reclamacoes->existeOutraAprovada((int) $achado['id'], (int) $reclamacao['id'])) {
            throw new DomainException('Já existe outra reclamação aprovada para este achado.', 409);
        }
    }
}
