<?php

declare(strict_types=1);

// Procuras dos alunos (objetos perdidos): registar, marcar como encontrado e ver as sugestões da IA.
trait ItemPerdidos
{
    // Regista um objeto perdido associado ao utilizador autenticado.
    // Guarda o perdido e o trabalho da IA em conjunto;
    // se uma das gravações falhar, nenhuma das duas fica guardada.
    public function criarPerdido(): void
    {
        $utilizador = exigirAutenticacao($this->pdo);
        exigirCsrf();

        $dados = ItemValidator::lerDadosArtigo();

        try {
            $this->pdo->beginTransaction();

            $id = $this->artigos->criarPerdido(
                $utilizador['id'],
                $dados
            );

            // Os novos artigos começam na versão 1.
            $this->filaIa->agendar($id, 1);

            registarAuditoria($this->pdo, 'perdido_registado', (int) $utilizador['id'], 'artigo', $id);

            $this->pdo->commit();

        } catch (Throwable $erro) {
            falhaNaTransacao($this->pdo, $erro, [
                BD_ASSOCIACAO_INVALIDA => ['Não foi possível associar o registo. Confirma a categoria e o local selecionados.', 422],
            ]);
        }

        responderJson([
            'estado' => 'ok',
            'mensagem' => 'Objeto perdido registado.',
            'item' => [
                'id' => $id,
                'referencia' => Item::formatarReferenciaPerdido($id),
                'tipo' => 'lost',
                'estado' => 'ativo',
                'ia_estado' => 'pendente',
            ]
        ], 201);
    }

    // Permite ao autor marcar o seu objeto perdido como resolvido.
    public function resolver(int $id): void
    {
        $utilizador = exigirAutenticacao($this->pdo);
        exigirCsrf();

        $artigo = $this->artigos->procurarPorId($id);

        // Apenas o autor pode executar esta operação.
        if (
            $artigo === null
            || (int) $artigo['user_id'] !== $utilizador['id']
        ) {
            responderErro('Artigo não encontrado.', 404);
        }

        // A opção "Já encontrei" aplica-se apenas aos perdidos.
        if ($artigo['tipo'] !== 'lost') {
            responderErro('Esta operação aplica-se apenas a objetos perdidos.', 409);
        }

        // Se o perdido já foi marcado como resolvido, responde com sucesso sem o alterar.
        if ($artigo['estado'] !== 'resolvido') {
            if ($artigo['estado'] !== 'ativo') {
                responderErro('Só podes resolver um objeto perdido ativo.', 409);
            }

            $alterado = $this->artigos->marcarResolvido(
                $id,
                $utilizador['id']
            );

            // Outra operação pode ter alterado o estado depois da consulta;
            // confirma o resultado antes de responder ao utilizador.
            if (!$alterado) {
                responderErro('O artigo foi alterado entretanto. '
                    . 'Atualiza os dados antes de tentar novamente.', 409);
            }

            registarAuditoria($this->pdo, 'perdido_resolvido', (int) $utilizador['id'], 'artigo', $id);
        }

        responderJson([
            'estado' => 'ok',
            'mensagem' => 'Objeto perdido marcado como resolvido.',
            'item' => [
                'id' => $id,
                'referencia' => Item::formatarReferenciaPerdido($id),
                'estado' => 'resolvido',
            ]
        ]);
    }

    // Devolve os achados que a IA sugeriu para um perdido do próprio utilizador.
    // ia_estado diz se a análise ainda decorre ('pendente'), terminou ('analisado') ou falhou ('erro'),
    // para o ecrã de «Encontrar» saber se deve esperar mais um pouco.
    public function sugestoes(int $id): void
    {
        $utilizador = exigirAutenticacao($this->pdo);

        $artigo = $this->artigos->procurarPorId($id);

        $podeVer = $artigo !== null
            && $artigo['tipo'] === 'lost'
            && (
                (int) $artigo['user_id'] === (int) $utilizador['id']
                || $utilizador['role'] === 'admin'
            );

        if (!$podeVer) {
            responderErro('Artigo não encontrado.', 404);
        }

        responderJson([
            'estado' => 'ok',
            'ia_estado' => $artigo['ia_estado'],
            'sugestoes' => $this->artigos->listarSugestoesIa($id),
        ]);
    }
}
