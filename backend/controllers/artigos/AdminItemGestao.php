<?php

declare(strict_types=1);

// Edição e arquivo de artigos pela equipa.
trait AdminItemGestao
{
    // Guarda a edição do artigo (PUT /api/admin/items/{id}) e, se o conteúdo mudou, volta a pôr
    // o objeto na fila da IA e ajusta as reclamações e os códigos que dependiam da versão antiga.
    // Tudo na mesma transação, para não ficarem dados a meio.
    public function atualizar(int $id): void
    {
        $utilizador = exigirAdministrador($this->pdo);
        exigirCsrf();

        header('Cache-Control: private, no-store');

        $artigo = $this->artigos->procurarParaGestao($id)
            ?? responderErro('Artigo não encontrado.', 404);

        $eAchado = $artigo['tipo'] === 'found';
        $eAchadoRecebido = $eAchado && $artigo['estado_recepcao'] === 'na_recepcao';

        // Os campos aceites dependem do tipo: pergunta secreta só em achados, prateleira e notas
        // internas só em achados que já estão na receção.
        $dados = ItemValidator::lerDadosArtigo($eAchadoRecebido, $eAchado, $eAchado);

        try {
            $this->pdo->beginTransaction();

            $this->confirmarQueNaoMudou($id, $artigo);

            if (array_key_exists('localizacao_stock', $dados)) {
                $this->artigos->garantirPrateleiraLivre($dados['localizacao_stock'], $id);
            }

            $resultado = $this->artigos->atualizarPelaEquipa($id, $dados);
            $efeitos = $this->aplicarEfeitosDaEdicao($id, $eAchado, $resultado);

            registarAuditoria($this->pdo, 'artigo_editado', (int) $utilizador['id'], 'artigo', $id, [
                'campos' => array_keys($dados),
                'versao' => $resultado['versao'],
                'aprovacoes_revogadas' => $efeitos['aprovacoes_revogadas'],
            ]);

            $this->pdo->commit();
        } catch (Throwable $erro) {
            falhaNaTransacao($this->pdo, $erro, mensagensDeConflito() + [
                BD_ASSOCIACAO_INVALIDA => [
                    'Não foi possível associar o registo. Confirma a categoria, o local e o ponto de recolha.',
                    422,
                ],
            ]);
        }

        responderJson([
            'estado' => 'ok',
            'mensagem' => $resultado['alterado'] ? 'Artigo atualizado.' : 'Os dados já estavam atualizados.',
            'alterado' => $resultado['alterado'],
            'item' => [
                'id' => $id,
                'tipo' => $artigo['tipo'],
                'versao' => $resultado['versao'],
                'ia_estado' => $resultado['ia_estado'],
            ],
            'ia_agendada' => $resultado['reagendar_ia'],
            'aprovacoes_revogadas' => $efeitos['aprovacoes_revogadas'],
            'codigos_cancelados' => $efeitos['codigos_cancelados'],
        ]);
    }

    // Dentro da transação: bloqueia o artigo e confirma que continua ativo e igual ao que se leu
    // antes de validar os dados (mesmo tipo, mesmo estado na receção, mesma versão).
    private function confirmarQueNaoMudou(int $id, array $lido): void
    {
        $atual = $this->artigos->procurarParaGestao($id, true);

        if ($atual === null) {
            throw new DomainException('Artigo não encontrado.', 404);
        }

        if ($atual['estado'] !== 'ativo') {
            throw new DomainException('Só é possível editar artigos ativos.', 409);
        }

        if (
            $atual['tipo'] !== $lido['tipo']
            || $atual['estado_recepcao'] !== $lido['estado_recepcao']
            || (int) $atual['versao'] !== (int) $lido['versao']
        ) {
            throw new DomainException('O artigo foi alterado entretanto. Atualiza os dados.', 409);
        }
    }

    // Se o conteúdo do achado mudou (nova versão), as aprovações e os códigos dados para a versão
    // antiga deixam de valer; e a IA volta a analisar o artigo. Devolve quantos foram afetados.
    private function aplicarEfeitosDaEdicao(int $id, bool $eAchado, array $resultado): array
    {
        $efeitos = ['aprovacoes_revogadas' => 0, 'codigos_cancelados' => 0];

        if ($eAchado && $resultado['versao_alterada']) {
            $efeitos = (new Reclamacao($this->pdo))->atualizarAposEdicaoDoAchado(
                $id,
                $resultado['versao_anterior'],
                $resultado['versao'],
                $resultado['pergunta_alterada']
            );
        }

        if ($resultado['reagendar_ia']) {
            $this->filaIa->agendar($id, $resultado['versao']);
        }

        return $efeitos;
    }

    // Permite à equipa arquivar um artigo ativo.
    public function arquivar(int $id): void
    {
        $utilizador = exigirAdministrador($this->pdo);
        exigirCsrf();

        $artigo = $this->artigos->procurarPorId($id);

        if ($artigo === null) {
            responderErro('Artigo não encontrado.', 404);
        }

        // Se o artigo já está arquivado, responde com sucesso sem voltar a alterá-lo.
        if ($artigo['estado'] !== 'arquivado') {
            if ($artigo['estado'] !== 'ativo') {
                responderErro('Só é possível arquivar artigos ativos.', 409);
            }

            $alterado = $this->artigos->arquivar($id);

            // Se o artigo mudou depois da consulta inicial, não continua com dados antigos.
            if (!$alterado) {
                responderErro('O artigo foi alterado entretanto. '
                    . 'Atualiza os dados antes de tentar novamente.', 409);
            }

            registarAuditoria($this->pdo, 'artigo_arquivado', (int) $utilizador['id'], 'artigo', $id);
        }

        responderJson([
            'estado' => 'ok',
            'mensagem' => 'Artigo arquivado.',
            'item' => [
                'id' => $id,
                'estado' => 'arquivado',
            ]
        ]);
    }

}
