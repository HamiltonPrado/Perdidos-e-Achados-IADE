<?php

declare(strict_types=1);

// A equipa autoriza uma nova tentativa depois de uma recusa (POST /api/admin/claims/{id}/reopen).
trait ReclamacaoReabertura
{
    public function reabrir(int $id): void
    {
        $admin = exigirAdministrador($this->pdo);
        exigirCsrf();

        header('Cache-Control: private, no-store');

        $referencia = $this->reclamacoes->procurarPorId($id)
            ?? responderErro('Reclamação não encontrada.', 404);

        $achadoId = (int) $referencia['item_achado_id'];
        $perdidoId = inteiroOuNulo($referencia['item_perdido_id']);

        try {
            $this->pdo->beginTransaction();

            [$reclamacao, $artigos] = $this->bloquearReclamacao($id, $achadoId, $perdidoId);
            $achado = $artigos[$achadoId];

            if ($reclamacao['estado'] !== 'recusada') {
                throw new DomainException('Só é possível reabrir reclamações recusadas.', 409);
            }

            if (!Item::achadoNaRececao($achado)) {
                throw new DomainException('O objeto já não está disponível para reclamação.', 409);
            }

            if (!Item::temPerguntaSecreta($achado)) {
                throw new DomainException('Define primeiro a pergunta secreta do objeto.', 409);
            }

            if ($this->reclamacoes->existeOutraAprovada($achadoId, $id)) {
                throw new DomainException('Já existe outra reclamação aprovada para este objeto.', 409);
            }

            if (!$this->reclamacoes->reabrir($id, (int) $admin['id'])) {
                throw new DomainException('Não foi possível reabrir a reclamação.', 409);
            }

            // Avisa o aluno de que pode responder outra vez (arquiva a notificação da recusa).
            $this->notificacoes->criarDePedido($id, 'pedido_reaberto');

            registarAuditoria($this->pdo, 'reclamacao_reaberta', (int) $admin['id'], 'reclamacao', $id);

            $this->pdo->commit();
        } catch (Throwable $erro) {
            falhaNaTransacao($this->pdo, $erro, mensagensDeConflito());
        }

        responderJson([
            'estado' => 'ok',
            'mensagem' => 'Reclamação reaberta. O aluno pode enviar uma nova resposta.',
            'reclamacao' => [
                'id' => $id,
                'item_achado_id' => $achadoId,
                'estado' => 'reaberta',
                'reaberta_por' => (int) $admin['id'],
            ],
        ]);
    }
}
