<?php

declare(strict_types=1);

trait ReclamacaoGestao
{
    public function decidir(
        int $id,
        int $adminId,
        array $dados
    ): bool {
        if (!$this->pdo->inTransaction()) {
            throw new LogicException(
                'A decisão exige uma transação.'
            );
        }

        if (
            !in_array(
                $dados['estado'],
                ['aprovada', 'recusada'],
                true
            )
        ) {
            throw new InvalidArgumentException(
                'Estado de decisão inválido.'
            );
        }

        $consulta = $this->pdo->prepare(
            "UPDATE reclamacoes
             SET estado = :estado,
                 motivo_decisao = :motivo_decisao,
                 decidido_por = :decidido_por,
                 decidido_em = CURRENT_TIMESTAMP
             WHERE id = :id
               AND estado = 'pendente'"
        );

        $consulta->execute([
            'estado' => $dados['estado'],
            'motivo_decisao' => $dados['motivo_decisao'],
            'decidido_por' => $adminId,
            'id' => $id,
        ]);

        return $consulta->rowCount() === 1;
    }

    // Permite uma nova resposta se a pergunta mudou ou a equipa reabriu a reclamação.
    public function reenviarDesatualizada(int $id, int $userId, array $achado, array $dados): bool
    {
        if (!$this->pdo->inTransaction()) {
            throw new LogicException('O reenvio da reclamação exige uma transação.');
        }

        // O controller já bloqueou o artigo antes de chegar aqui.
        $reclamacao = $this->procurarPorId($id, true);

        $podeReenviar = $reclamacao !== null
            && (int) $reclamacao['user_id'] === $userId
            && (int) $reclamacao['item_achado_id'] === (int) $achado['id']
            && (
                $reclamacao['estado'] === 'reaberta'
                || (
                    in_array($reclamacao['estado'], ['pendente', 'aprovada'], true)
                    && $reclamacao['pergunta_secreta'] !== $achado['pergunta_secreta']
                )
            );

        if (!$podeReenviar) {
            return false;
        }

        $consulta = $this->pdo->prepare(
            "UPDATE reclamacoes
             SET item_perdido_id = :item_perdido_id, match_id = NULL,
                 versao_item = :versao_item, pergunta_secreta = :pergunta_secreta,
                 resposta = :resposta, informacao_adicional = :informacao_adicional,
                 estado = 'pendente', decidido_por = NULL, motivo_decisao = NULL, decidido_em = NULL
             WHERE id = :id"
        );

        $consulta->execute([
            'item_perdido_id' => $dados['item_perdido_id'],
            'versao_item' => (int) $achado['versao'],
            'pergunta_secreta' => $achado['pergunta_secreta'],
            'resposta' => $dados['resposta'],
            'informacao_adicional' => $dados['informacao_adicional'],
            'id' => $id,
        ]);

        // A nova resposta precisa de aprovação antes de gerar outro código.
        $this->cancelarCodigosPendentes('reclamacao_id', $id);

        return true;
    }

    // Reabre uma reclamação recusada, por decisão da equipa.
    public function reabrir(int $id, int $adminId): bool
    {
        if (!$this->pdo->inTransaction()) {
            throw new LogicException(
                'A reabertura da reclamação exige uma transação.'
            );
        }

        $consulta = $this->pdo->prepare(
            "UPDATE reclamacoes
         SET estado = 'reaberta',
             reaberta_por = :reaberta_por,
             reaberta_em = CURRENT_TIMESTAMP
         WHERE id = :id
           AND estado = 'recusada'"
        );

        $consulta->execute([
            'reaberta_por' => $adminId,
            'id' => $id,
        ]);

        return $consulta->rowCount() === 1;
    }

    public function atualizarAposEdicaoDoAchado(
        int $achadoId,
        int $versaoAnterior,
        int $novaVersao,
        bool $perguntaAlterada
    ): array {
        if (!$this->pdo->inTransaction()) {
            throw new LogicException('A atualização das reclamações exige uma transação.');
        }

        if ($novaVersao <= $versaoAnterior) {
            throw new LogicException('A nova versão deve ser superior à anterior.');
        }

        // Como os dados do achado mudaram, as reclamações aprovadas voltam a pendente.
        $reavaliar = $this->pdo->prepare(
            "UPDATE reclamacoes
             SET estado = 'pendente', decidido_por = NULL, motivo_decisao = NULL,
                 decidido_em = NULL, match_id = NULL
             WHERE item_achado_id = :achado_id AND estado = 'aprovada'"
        );
        $reavaliar->execute(['achado_id' => $achadoId]);

        // Se a pergunta não mudou, mantém a resposta do aluno e liga-a à nova versão:
        // a equipa analisa essa resposta perante os novos dados.
        if (!$perguntaAlterada) {
            $this->pdo->prepare(
                "UPDATE reclamacoes AS r
                 INNER JOIN items AS i ON i.id = r.item_achado_id
                 SET r.versao_item = :nova_versao, r.match_id = NULL
                 WHERE r.item_achado_id = :achado_id
                   AND r.estado IN ('pendente', 'reaberta')
                   AND r.versao_item = :versao_anterior
                   AND i.versao = :versao_atual
                   AND BINARY r.pergunta_secreta = BINARY i.pergunta_secreta"
            )->execute([
                'nova_versao' => $novaVersao,
                'achado_id' => $achadoId,
                'versao_anterior' => $versaoAnterior,
                'versao_atual' => $novaVersao,
            ]);
        }

        return [
            'aprovacoes_revogadas' => $reavaliar->rowCount(),
            // Só podem voltar a ser emitidos depois de uma nova aprovação.
            'codigos_cancelados' => $this->cancelarCodigosPendentes('item_achado_id', $achadoId),
        ];
    }

    // Cancela os códigos de levantamento ainda pendentes de uma reclamação ou de um achado.
    // Devolve quantos foram cancelados.
    private function cancelarCodigosPendentes(string $coluna, int $id): int
    {
        if (!in_array($coluna, ['reclamacao_id', 'item_achado_id'], true)) {
            throw new LogicException('Coluna inválida.');
        }

        $consulta = $this->pdo->prepare(
            "UPDATE pedidos_levantamento SET estado = 'cancelado' WHERE $coluna = :id AND estado = 'pendente'"
        );
        $consulta->execute(['id' => $id]);

        return $consulta->rowCount();
    }

}
