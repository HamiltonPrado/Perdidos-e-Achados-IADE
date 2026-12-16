<?php

declare(strict_types=1);

// O aluno reclama um achado respondendo à pergunta secreta (POST /api/items/{id}/claims).
// Se já tinha uma reclamação para o objeto, só pode responder outra vez se a equipa a reabriu
// ou mudou a pergunta.
trait ReclamacaoCriacao
{
    public function criar(int $achadoId): void
    {
        $utilizador = exigirAutenticacao($this->pdo);
        exigirCsrf();

        $alunoId = (int) $utilizador['id'];
        $dados = ReclamacaoValidator::lerDados();
        $perdidoId = $dados['item_perdido_id'];

        if ($perdidoId === $achadoId) {
            responderErro('O perdido e o achado devem ser diferentes.', 422);
        }

        try {
            $this->pdo->beginTransaction();

            $ids = $perdidoId === null ? [$achadoId] : [$achadoId, $perdidoId];
            $artigos = $this->artigos->bloquearPorOrdem($ids);
            $achado = $artigos[$achadoId];

            $this->validarAchadoReclamavel($achado);

            if ($perdidoId !== null) {
                $this->validarPerdidoDoAluno($artigos[$perdidoId], $alunoId);
            }

            [$id, $codigoHttp] = $this->guardarResposta($alunoId, $achado, $dados);

            registarAuditoria($this->pdo, $codigoHttp === 201 ? 'reclamacao_criada' : 'reclamacao_reenviada', $alunoId, 'reclamacao', $id, ['achado_id' => $achadoId]);

            $this->pdo->commit();
        } catch (Throwable $erro) {
            falhaNaTransacao($this->pdo, $erro, [
                BD_DUPLICADO => ['Já existe uma reclamação tua para este objeto.', 409],
                BD_ASSOCIACAO_INVALIDA => ['Uma associação deixou de ser válida. Atualiza os dados.', 422],
            ]);
        }

        // Devolve a reclamação completa, com os mesmos campos de GET /api/claims/mine.
        $reclamacao = $this->reclamacoes->procurarDoAluno($id, $alunoId) ?? [
            'id' => $id,
            'item_achado_id' => $achadoId,
            'item_perdido_id' => $perdidoId,
            'estado' => 'pendente',
        ];

        responderJson([
            'estado' => 'ok',
            'mensagem' => 'Reclamação enviada para análise da equipa.',
            'reclamacao' => $reclamacao,
        ], $codigoHttp);
    }

    private function validarAchadoReclamavel(array $achado): void
    {
        if (!Item::achadoNaRececao($achado)) {
            throw new DomainException('O objeto não está disponível para reclamação.', 409);
        }

        if (!Item::temPerguntaSecreta($achado)) {
            throw new DomainException('A equipa ainda não definiu a pergunta deste objeto.', 409);
        }
    }

    // A procura indicada (opcional) tem de ser do próprio aluno e estar ativa.
    private function validarPerdidoDoAluno(array $perdido, int $alunoId): void
    {
        if ($perdido['tipo'] !== 'lost' || (int) $perdido['user_id'] !== $alunoId) {
            throw new DomainException('Objeto perdido não encontrado.', 404);
        }

        if ($perdido['estado'] !== 'ativo') {
            throw new DomainException('O perdido associado deve estar ativo.', 409);
        }
    }

    // Cria a reclamação (201) ou volta a enviar a que já existia (200), se a equipa a reabriu ou
    // mudou a pergunta. Devolve [ID da reclamação, código HTTP].
    private function guardarResposta(int $alunoId, array $achado, array $dados): array
    {
        $existente = $this->reclamacoes->procurarPorAlunoEAchado($alunoId, (int) $achado['id']);

        if ($existente === null) {
            return [$this->reclamacoes->criar($alunoId, $achado, $dados), 201];
        }

        if ($existente['estado'] === 'recusada') {
            throw new DomainException(
                'A tua reclamação foi recusada. Consulta o motivo e fala presencialmente com a equipa da receção.',
                409
            );
        }

        if ($existente['estado'] === 'cancelada') {
            throw new DomainException('Esta reclamação foi cancelada. Contacta a equipa da receção.', 409);
        }

        $id = (int) $existente['id'];

        if (!$this->reclamacoes->reenviarDesatualizada($id, $alunoId, $achado, $dados)) {
            throw new DomainException(
                'Já existe uma reclamação tua para este objeto e a pergunta não foi alterada.',
                409
            );
        }

        // O aluno respondeu outra vez: a notificação «podes responder» deixa de estar ativa.
        $this->notificacoes->arquivarPorReclamacao($id);

        return [$id, 200];
    }
}
