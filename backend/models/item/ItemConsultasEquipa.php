<?php

declare(strict_types=1);

// Consultas só da equipa da receção: inventário e dados internos de gestão.
trait ItemConsultasEquipa
{
    // Lista todos os artigos para a gestão pela equipa.
    public function listarTodos(): array
    {
        $sql = '
            SELECT
                i.id,
                i.tipo,
                i.titulo,
                i.descricao,
                i.user_id,
                u.nome AS reportado_por,
                c.nome AS categoria,
                l.nome AS local,
                p.nome AS ponto_recolha,
                i.data_ocorrencia,
                i.estado,
                i.estado_recepcao,
                i.localizacao_stock,
                i.observacoes_internas,
                i.entregue_por,
                i.recebido_por,
                i.recebido_em,
                i.ia_estado,
                i.criado_em,
                (
                    SELECT MIN(f.id)
                    FROM item_photos AS f
                    WHERE f.item_id = i.id
                ) AS foto_id
            FROM items AS i
            INNER JOIN users AS u ON u.id = i.user_id
            INNER JOIN categories AS c ON c.id = i.category_id
            INNER JOIN locations AS l ON l.id = i.location_id
            LEFT JOIN pontos_recolha AS p ON p.id = i.ponto_recolha_id
            ORDER BY i.criado_em DESC, i.id DESC
        ';

        $consulta = $this->pdo->query($sql);

        return array_map([$this, 'adicionarReferencia'], $consulta->fetchAll());
    }

    // Lê os dados internos de que a equipa precisa para gerir o artigo.
    public function procurarParaGestao(
        int $id,
        bool $bloquear = false
    ): ?array {
        if ($bloquear && !$this->pdo->inTransaction()) {
            throw new LogicException(
                'O bloqueio do artigo exige uma transação.'
            );
        }

        $sql = '
        SELECT
            id,
            user_id,
            tipo,
            estado,
            estado_recepcao,
            titulo,
            descricao,
            category_id,
            location_id,
            ponto_recolha_id,
            data_ocorrencia,
            pergunta_secreta,
            resposta_esperada,
            localizacao_stock,
            observacoes_internas,
            entregue_por,
            recebido_por,
            recebido_em,
            versao,
            ia_estado
        FROM items
        WHERE id = :id
        LIMIT 1
    ';

        if ($bloquear) {
            $sql .= ' FOR UPDATE';
        }

        $consulta = $this->pdo->prepare($sql);
        $consulta->execute(['id' => $id]);

        $artigo = $consulta->fetch();

        return $artigo === false ? null : $this->adicionarReferencia($artigo);
    }

    // Detalhe de um artigo para a página da equipa: os campos de gestão e também os nomes
    // (categoria, local, ponto de recolha, quem registou) e os ids das fotos. Assim a página
    // não precisa de carregar o inventário inteiro só para mostrar os nomes.
    // Só leitura; para editar com bloqueio usa procurarParaGestao().
    public function procurarDetalheGestao(int $id): ?array
    {
        $consulta = $this->pdo->prepare('
            SELECT
                i.id,
                i.user_id,
                u.nome AS reportado_por,
                i.tipo,
                i.estado,
                i.estado_recepcao,
                i.titulo,
                i.descricao,
                i.category_id,
                c.nome AS categoria,
                i.location_id,
                l.nome AS local,
                i.ponto_recolha_id,
                p.nome AS ponto_recolha,
                i.data_ocorrencia,
                i.pergunta_secreta,
                i.resposta_esperada,
                i.localizacao_stock,
                i.observacoes_internas,
                i.entregue_por,
                i.recebido_por,
                i.recebido_em,
                i.criado_em,
                i.versao,
                i.ia_estado
            FROM items AS i
            INNER JOIN users AS u ON u.id = i.user_id
            INNER JOIN categories AS c ON c.id = i.category_id
            INNER JOIN locations AS l ON l.id = i.location_id
            LEFT JOIN pontos_recolha AS p ON p.id = i.ponto_recolha_id
            WHERE i.id = :id
            LIMIT 1
        ');
        $consulta->execute(['id' => $id]);

        $artigo = $consulta->fetch();

        if ($artigo === false) {
            return null;
        }

        $fotos = $this->pdo->prepare(
            'SELECT id FROM item_photos WHERE item_id = :id ORDER BY id'
        );
        $fotos->execute(['id' => $id]);
        $artigo['foto_ids'] = array_map('intval', $fotos->fetchAll(PDO::FETCH_COLUMN));

        return $this->adicionarReferencia($artigo);
    }
}
