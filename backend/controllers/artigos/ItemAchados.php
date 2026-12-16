<?php

declare(strict_types=1);

// Achados vistos pelos alunos: o catálogo «Encontrar» (com filtros) e o registo de um achado.
trait ItemAchados
{
    // Lista os achados disponíveis para utilizadores autenticados.
    public function listarAchados(): void
    {
        exigirAutenticacao($this->pdo);

        $pagina = filter_var(
            $_GET['pagina'] ?? '1',
            FILTER_VALIDATE_INT,
            ['options' => [
                'min_range' => 1,
                'max_range' => 1000000,
            ]]
        );

        if ($pagina === false) {
            responderErro('Página inválida.', 422);

            return;
        }

        $filtros = $this->lerFiltrosAchados();

        $limite = 20;
        $offset = ($pagina - 1) * $limite;

        $artigos = $this->artigos->listarAchadosDisponiveis(
            $limite,
            $offset,
            $filtros
        );

        responderJson([
            'estado' => 'ok',
            'artigos' => $artigos,
            'paginacao' => [
                'pagina' => $pagina,
                'por_pagina' => $limite,
                'total' => $this->artigos->contarAchadosDisponiveis($filtros),
            ],
        ]);
    }

    // Lê os filtros opcionais da lista de achados: ?q=&categoria=&local=&ordem=
    // Parâmetros vazios são ignorados; valores inválidos devolvem 422.
    private function lerFiltrosAchados(): array
    {
        $filtros = [];

        foreach (['categoria', 'local'] as $campo) {
            $valor = $_GET[$campo] ?? '';

            if ($valor === '') {
                continue;
            }

            $id = filter_var(
                $valor,
                FILTER_VALIDATE_INT,
                ['options' => ['min_range' => 1]]
            );

            if ($id === false) {
                responderErro('Filtro de ' . $campo . ' inválido.', 422);
            }

            $filtros[$campo] = $id;
        }

        $q = $_GET['q'] ?? '';

        if (!is_string($q)) {
            responderErro('Pesquisa inválida.', 422);
        }

        $q = trim($q);

        if ($q !== '') {
            if (mb_strlen($q) > 100) {
                responderErro('A pesquisa pode ter no máximo 100 caracteres.', 422);
            }

            $filtros['q'] = $q;
        }

        $ordem = $_GET['ordem'] ?? 'recentes';

        if (!in_array($ordem, ['recentes', 'antigos'], true)) {
            responderErro('Ordem inválida.', 422);
        }

        $filtros['ordem'] = $ordem;

        return $filtros;
    }

    // Regista um achado que o aluno ainda vai entregar à equipa.
    public function criarAchado(): void
    {
        $utilizador = exigirAutenticacao($this->pdo);
        exigirCsrf();

        // O aluno regista o objeto; a equipa define os dados de verificação.
        $dados = ItemValidator::lerDadosArtigo();

        try {
            $id = $this->artigos->criarAchadoPorAluno(
                (int) $utilizador['id'],
                $dados
            );
        } catch (Throwable $erro) {
            falhaNaTransacao($this->pdo, $erro, [
                BD_ASSOCIACAO_INVALIDA => ['Não foi possível associar o registo. Confirma a categoria e o local selecionados.', 422],
            ]);
        }

        registarAuditoria($this->pdo, 'achado_registado', (int) $utilizador['id'], 'artigo', $id);

        responderJson([
            'estado' => 'ok',
            'mensagem' => 'Objeto registado. Entrega-o à equipa '
                . 'para confirmar a entrada na receção.',
            'item' => [
                'id' => $id,
                'referencia' => Item::formatarReferenciaEntrega($id),
                'tipo' => 'found',
                'estado' => 'ativo',
                'estado_recepcao' => 'por_entregar',
            ],
        ], 201);
    }
}
