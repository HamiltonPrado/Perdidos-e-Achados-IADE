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

    // Campos que só dizem respeito à receção (onde está guardado, notas, quem o trouxe):
    // mudá-los não altera o objeto em si, por isso não cria uma versão nova nem chama a IA.
    private const CAMPOS_STOCK = ['localizacao_stock', 'observacoes_internas', 'entregue_por'];

    // Guarda a edição feita pela equipa (dentro de uma transação). Só grava o que mudou.
    // Devolve um resumo para o controller: se mudou, a versão antes e depois, se a pergunta
    // secreta mudou e se a IA tem de voltar a analisar o artigo.
    public function atualizarPelaEquipa(int $id, array $dados): array
    {
        if (!$this->pdo->inTransaction()) {
            throw new LogicException('A edição do artigo exige uma transação.');
        }

        $atual = $this->procurarParaGestao($id, true);

        if ($atual === null) {
            throw new DomainException('Artigo não encontrado.', 404);
        }

        if ($atual['estado'] !== 'ativo') {
            throw new DomainException('Só é possível editar artigos ativos.', 409);
        }

        $eAchado = $atual['tipo'] === 'found';
        $eAchadoRecebido = $eAchado && $atual['estado_recepcao'] === 'na_recepcao';

        if (!$eAchadoRecebido && array_intersect(self::CAMPOS_STOCK, array_keys($dados))) {
            throw new DomainException('Os dados de stock aplicam-se a achados já recebidos.', 409);
        }

        // Só os campos permitidos para este tipo; os que não vieram no pedido ficam como estão.
        $novos = array_intersect_key($dados, array_flip(self::camposEditaveis($eAchado)));
        $novos['ponto_recolha_id'] = $eAchadoRecebido ? $dados['ponto_recolha_id'] : null;

        $alteracoes = self::alteracoes($atual, $novos);
        $mudouVersao = array_diff(array_keys($alteracoes), self::CAMPOS_STOCK) !== [];

        $versaoAnterior = (int) $atual['versao'];

        $resultado = [
            'alterado' => $alteracoes !== [],
            'versao_anterior' => $versaoAnterior,
            'versao' => $versaoAnterior + ($mudouVersao ? 1 : 0),
            'versao_alterada' => $mudouVersao,
            'pergunta_alterada' => array_key_exists('pergunta_secreta', $alteracoes),
            'ia_estado' => $mudouVersao ? 'pendente' : $atual['ia_estado'],
            'reagendar_ia' => $mudouVersao && ($atual['tipo'] === 'lost' || $eAchadoRecebido),
        ];

        if ($alteracoes !== []) {
            $this->gravarAlteracoes($id, $alteracoes, $mudouVersao);
        }

        return $resultado;
    }

    private static function camposEditaveis(bool $eAchado): array
    {
        $campos = ['titulo', 'descricao', 'category_id', 'location_id', 'data_ocorrencia'];

        return $eAchado
            ? array_merge($campos, ['pergunta_secreta', 'resposta_esperada'], self::CAMPOS_STOCK)
            : $campos;
    }

    // Compara os valores novos com os guardados e devolve só os que mudaram ([campo => valor]).
    // Os IDs vêm da base de dados como texto: são convertidos para comparar números com números.
    private static function alteracoes(array $atual, array $novos): array
    {
        $alteracoes = [];

        foreach ($novos as $campo => $valor) {
            $anterior = $atual[$campo];

            if (in_array($campo, ['category_id', 'location_id', 'ponto_recolha_id'], true)) {
                $anterior = inteiroOuNulo($anterior);
                $valor = inteiroOuNulo($valor);
            }

            if ($anterior !== $valor) {
                $alteracoes[$campo] = $valor;
            }
        }

        return $alteracoes;
    }

    // UPDATE só das colunas que mudaram. Os nomes das colunas vêm da lista fixa de
    // camposEditaveis(), nunca de quem envia o pedido. Uma versão nova volta a pôr a IA pendente.
    private function gravarAlteracoes(int $id, array $alteracoes, bool $mudouVersao): void
    {
        $atribuicoes = [];
        $parametros = ['id' => $id];

        foreach ($alteracoes as $campo => $valor) {
            $atribuicoes[] = $campo . ' = :' . $campo;
            $parametros[$campo] = $valor;
        }

        if ($mudouVersao) {
            $atribuicoes[] = 'versao = versao + 1';
            $atribuicoes[] = "ia_estado = 'pendente'";
            $atribuicoes[] = 'ia_erro = NULL';
        }

        $consulta = $this->pdo->prepare(
            'UPDATE items SET ' . implode(', ', $atribuicoes) . " WHERE id = :id AND estado = 'ativo'"
        );

        $consulta->execute($parametros);

        if ($consulta->rowCount() !== 1) {
            throw new DomainException('Não foi possível atualizar o artigo.', 409);
        }
    }

}
