<?php

declare(strict_types=1);

trait ItemGestao
{
    // Uma prateleira guarda um só objeto: falha (409) se outro achado que ainda está na receção
    // já a ocupa. `$excetoId` é o próprio objeto, quando se edita sem mudar de prateleira.
    // Chamar dentro da transação que grava a prateleira.
    public function garantirPrateleiraLivre(?string $prateleira, int $excetoId = 0): void
    {
        if ($prateleira === null || $prateleira === '') {
            return;
        }

        $consulta = $this->pdo->prepare(
            "SELECT id, titulo
             FROM items
             WHERE tipo = 'found'
               AND estado = 'ativo'
               AND estado_recepcao = 'na_recepcao'
               AND localizacao_stock = :prateleira
               AND id <> :exceto
             LIMIT 1
             FOR UPDATE"
        );

        $consulta->execute([
            'prateleira' => $prateleira,
            'exceto' => $excetoId,
        ]);

        $ocupante = $consulta->fetch();

        if ($ocupante !== false) {
            throw new DomainException(
                'A ' . $prateleira . ' já tem outro objeto ('
                . self::formatarReferenciaAchado((int) $ocupante['id'])
                . ' · ' . $ocupante['titulo'] . '). Escolhe outra prateleira.',
                409
            );
        }
    }

    // Marca um perdido ativo como resolvido pelo próprio utilizador.
    public function marcarResolvido(int $id, int $userId): bool
    {
        $sql = "
            UPDATE items
            SET estado = 'resolvido'
            WHERE id = :id
              AND user_id = :user_id
              AND tipo = 'lost'
              AND estado = 'ativo'
        ";

        $consulta = $this->pdo->prepare($sql);

        $consulta->execute([
            'id' => $id,
            'user_id' => $userId
        ]);

        return $consulta->rowCount() === 1;
    }

    // Arquiva um artigo apenas se ainda estiver ativo.
    public function arquivar(int $id): bool
    {
        $consulta = $this->pdo->prepare(
            "UPDATE items
         SET estado = 'arquivado',
             localizacao_stock = NULL
         WHERE id = :id
           AND estado = 'ativo'"
        );

        $consulta->execute([
            'id' => $id
        ]);

        return $consulta->rowCount() === 1;
    }

    // Depois de alterar as fotos, deixa de usar a análise anterior da IA.
    // Executa este método depois de bloquear o artigo na base de dados,
    // dentro da transação que guarda as alterações em conjunto.
    public function marcarAnalisePendente(int $id): void
    {
        $consulta = $this->pdo->prepare(
            "UPDATE items
         SET versao = versao + 1,
             ia_estado = 'pendente',
             ia_erro = NULL
         WHERE id = :id
           AND estado = 'ativo'"
        );

        $consulta->execute([
            'id' => $id
        ]);

        if ($consulta->rowCount() !== 1) {
            throw new RuntimeException(
                'Não foi possível preparar a nova análise do artigo.'
            );
        }
    }

    // Marca um artigo como devolvido apenas se ainda estiver ativo.
    public function marcarDevolvido(int $id): bool
    {
        $consulta = $this->pdo->prepare(
            "UPDATE items
         SET estado = 'devolvido',
             localizacao_stock = NULL
         WHERE id = :id
           AND estado = 'ativo'"
        );

        $consulta->execute([
            'id' => $id
        ]);

        return $consulta->rowCount() === 1;
    }

    // Regista que a equipa recebeu fisicamente o objeto na receção.
    public function confirmarEntrada(
        int $id,
        int $adminId,
        array $dados
    ): bool {
        if (!$this->pdo->inTransaction()) {
            throw new LogicException(
                'A confirmação de entrada exige uma transação.'
            );
        }

        $sql = "
            UPDATE items
            SET estado_recepcao = 'na_recepcao',
                ponto_recolha_id = :ponto_recolha_id,
                localizacao_stock = :localizacao_stock,
                observacoes_internas = :observacoes_internas,
                pergunta_secreta = :pergunta_secreta,
                resposta_esperada = :resposta_esperada,
                recebido_por = :recebido_por,
                recebido_em = CURRENT_TIMESTAMP,
                versao = versao + 1,
                ia_estado = 'pendente',
                ia_erro = NULL
            WHERE id = :id
              AND tipo = 'found'
              AND estado = 'ativo'
              AND estado_recepcao = 'por_entregar'
        ";

        $consulta = $this->pdo->prepare($sql);

        $consulta->execute([
            'ponto_recolha_id' => $dados['ponto_recolha_id'],
            'localizacao_stock' => $dados['localizacao_stock'],
            'observacoes_internas' => $dados['observacoes_internas'],
            'pergunta_secreta' => $dados['pergunta_secreta'],
            'resposta_esperada' => $dados['resposta_esperada'],
            'recebido_por' => $adminId,
            'id' => $id,
        ]);

        return $consulta->rowCount() === 1;
    }

    public function atualizarPelaEquipa(int $id, array $dados): array
    {
        if (!$this->pdo->inTransaction()) {
            throw new LogicException(
                'A edição do artigo exige uma transação.'
            );
        }

        $atual = $this->procurarParaGestao($id, true);

        if ($atual === null) {
            throw new DomainException('Artigo não encontrado.', 404);
        }

        if ($atual['estado'] !== 'ativo') {
            throw new DomainException(
                'Só é possível editar artigos ativos.',
                409
            );
        }

        $eAchado = $atual['tipo'] === 'found';

        $eAchadoRecebido =
            $eAchado
            && $atual['estado_recepcao'] === 'na_recepcao';

        $camposStock = [
            'localizacao_stock',
            'observacoes_internas',
            'entregue_por',
        ];

        if (
            !$eAchadoRecebido
            && array_intersect($camposStock, array_keys($dados))
        ) {
            throw new DomainException(
                'Os dados de stock aplicam-se a achados já recebidos.',
                409
            );
        }

        $campos = [
            'titulo',
            'descricao',
            'category_id',
            'location_id',
            'data_ocorrencia',
        ];

        if ($eAchado) {
            $campos = array_merge($campos, [
                'pergunta_secreta',
                'resposta_esperada',
                'localizacao_stock',
                'observacoes_internas',
                'entregue_por',
            ]);
        }

        // Mantém os valores guardados dos campos opcionais que não foram enviados.
        $novos = array_intersect_key(
            $dados,
            array_flip($campos)
        );

        $novos['ponto_recolha_id'] = $eAchadoRecebido
            ? $dados['ponto_recolha_id']
            : null;

        $alteracoes = [];

        foreach ($novos as $campo => $valor) {
            $anterior = $atual[$campo];

            if (in_array(
                $campo,
                ['category_id', 'location_id', 'ponto_recolha_id'],
                true
            )) {
                $anterior = $anterior === null ? null : (int) $anterior;
                $valor = $valor === null ? null : (int) $valor;
            }

            if ($anterior !== $valor) {
                $alteracoes[$campo] = $valor;
            }
        }

        // Se só mudar a localização de stock ou as notas internas,
        // mantém o número da versão do artigo: o conteúdo analisado não mudou.
        $mudouVersao = count(
            array_diff(array_keys($alteracoes), $camposStock)
        ) > 0;

        $versaoAnterior = (int) $atual['versao'];
        $novaVersao = $versaoAnterior + ($mudouVersao ? 1 : 0);

        $resultado = [
            'alterado' => $alteracoes !== [],
            'versao_anterior' => $versaoAnterior,
            'versao' => $novaVersao,
            'versao_alterada' => $mudouVersao,
            'pergunta_alterada' => array_key_exists(
                'pergunta_secreta',
                $alteracoes
            ),
            'ia_estado' => $mudouVersao
                ? 'pendente'
                : $atual['ia_estado'],
            'reagendar_ia' => $mudouVersao
                && ($atual['tipo'] === 'lost' || $eAchadoRecebido),
        ];

        if ($alteracoes === []) {
            return $resultado;
        }

        $atribuicoes = [];
        $parametros = ['id' => $id];

        // Só altera as colunas permitidas na lista acima;
        // os nomes das colunas não são escolhidos por quem envia o pedido.
        foreach ($alteracoes as $campo => $valor) {
            $atribuicoes[] = $campo . ' = :' . $campo;
            $parametros[$campo] = $valor;
        }

        if ($mudouVersao) {
            $atribuicoes = array_merge($atribuicoes, [
                'versao = versao + 1',
                "ia_estado = 'pendente'",
                'ia_erro = NULL',
            ]);
        }

        $consulta = $this->pdo->prepare(
            'UPDATE items
         SET ' . implode(', ', $atribuicoes) . "
         WHERE id = :id
           AND estado = 'ativo'"
        );

        $consulta->execute($parametros);

        if ($consulta->rowCount() !== 1) {
            throw new DomainException(
                'Não foi possível atualizar o artigo.',
                409
            );
        }

        return $resultado;
    }

}
