<?php

declare(strict_types=1);

// Consultas de um artigo e do aluno, e o bloqueio dos artigos dentro de uma transação.
trait ItemConsultas
{
    // Lista apenas os artigos do utilizador indicado.
    public function listarPorUtilizador(int $userId): array
    {
        $consulta = $this->pdo->prepare(
            'SELECT
            i.id,
            i.user_id,
            i.tipo,
            i.titulo,
            i.descricao,
            i.category_id,
            c.nome AS categoria,
            i.location_id,
            l.nome AS local,
            i.ponto_recolha_id,
            p.nome AS ponto_recolha,
            i.data_ocorrencia,
            i.estado,
            i.estado_recepcao,
            i.ia_estado,
            i.criado_em,
            i.atualizado_em,
            (
                SELECT MIN(f.id)
                FROM item_photos AS f
                WHERE f.item_id = i.id
            ) AS foto_id
         FROM items AS i
         INNER JOIN categories AS c ON c.id = i.category_id
         INNER JOIN locations AS l ON l.id = i.location_id
         LEFT JOIN pontos_recolha AS p
            ON p.id = i.ponto_recolha_id
         WHERE i.user_id = :user_id
         ORDER BY i.criado_em DESC, i.id DESC'
        );

        $consulta->execute([
            'user_id' => $userId,
        ]);

        return array_map([$this, 'adicionarReferencia'], $consulta->fetchAll());
    }

    // Procura um artigo pelo identificador.
    public function procurarPorId(int $id): ?array
    {
        $sql = '
            SELECT
                i.id,
                i.user_id,
                i.tipo,
                i.titulo,
                i.descricao,
                i.category_id,
                c.nome AS categoria,
                i.location_id,
                l.nome AS local,
                i.ponto_recolha_id,
                p.nome AS ponto_recolha,
                i.data_ocorrencia,
                i.estado,
                i.estado_recepcao,
                i.pergunta_secreta,
                i.ia_estado,
                i.criado_em,
                i.atualizado_em
            FROM items AS i
            INNER JOIN categories AS c ON c.id = i.category_id
            INNER JOIN locations AS l ON l.id = i.location_id
            LEFT JOIN pontos_recolha AS p ON p.id = i.ponto_recolha_id
            WHERE i.id = :id
            LIMIT 1
        ';

        $consulta = $this->pdo->prepare($sql);

        $consulta->execute([
            'id' => $id
        ]);

        $artigo = $consulta->fetch();

        return $artigo === false ? null : $this->adicionarReferencia($artigo);
    }

    // Consulta o artigo e impede outras operações de o alterarem
    // até esta transação terminar.
    public function procurarParaAtualizacao(int $id): ?array
    {
        $consulta = $this->pdo->prepare(
            'SELECT id, user_id, tipo, estado, estado_recepcao,
                ponto_recolha_id, versao, pergunta_secreta
         FROM items
         WHERE id = :id
         LIMIT 1
         FOR UPDATE'
        );

        $consulta->execute([
            'id' => $id
        ]);

        $artigo = $consulta->fetch();

        return $artigo === false ? null : $artigo;
    }

    // Bloqueia vários artigos (SELECT … FOR UPDATE) sempre por ordem do ID. Duas operações que
    // mexem nos mesmos artigos esperam uma pela outra em vez de se bloquearem mutuamente.
    // Devolve [id => artigo]; se um não existir, lança DomainException com $erro e $codigo.
    public function bloquearPorOrdem(
        array $ids,
        string $erro = 'Artigo não encontrado.',
        int $codigo = 404
    ): array {
        $ids = array_unique($ids);
        sort($ids, SORT_NUMERIC);

        $artigos = [];

        foreach ($ids as $id) {
            $artigo = $this->procurarParaAtualizacao($id);

            if ($artigo === null) {
                throw new DomainException($erro, $codigo);
            }

            $artigos[$id] = $artigo;
        }

        return $artigos;
    }

    // Um achado só pode ser reclamado, aprovado ou entregue se estiver ativo e já na receção.
    // Visível a qualquer aluno com sessão: procuras ativas e achados ativos já na receção.
    public static function visivelParaTodos(array $artigo): bool
    {
        return $artigo['estado'] === 'ativo'
            && ($artigo['tipo'] === 'lost' || $artigo['estado_recepcao'] === 'na_recepcao');
    }

    public static function achadoNaRececao(array $achado): bool
    {
        return $achado['tipo'] === 'found'
            && $achado['estado'] === 'ativo'
            && $achado['estado_recepcao'] === 'na_recepcao'
            && $achado['ponto_recolha_id'] !== null;
    }

    // A equipa tem de definir a pergunta secreta antes de o objeto poder ser reclamado.
    public static function temPerguntaSecreta(array $achado): bool
    {
        return is_string($achado['pergunta_secreta'])
            && trim($achado['pergunta_secreta']) !== '';
    }
}
