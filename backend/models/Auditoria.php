<?php

declare(strict_types=1);

// Leitura do registo de auditoria (a escrita é feita por registarAuditoria(), em helpers/).
class Auditoria
{
    public function __construct(private PDO $pdo)
    {
    }

    // Os registos mais recentes primeiro, com o nome de quem fez a ação.
    // Filtros opcionais: acao (exata), user_id e antes_de (id, para pedir a página seguinte).
    public function listar(array $filtros, int $limite): array
    {
        $condicoes = [];
        $valores = [];

        foreach (['acao' => 'a.acao = :acao', 'user_id' => 'a.user_id = :user_id', 'antes_de' => 'a.id < :antes_de'] as $campo => $condicao) {
            if (isset($filtros[$campo])) {
                $condicoes[] = $condicao;
                $valores[$campo] = $filtros[$campo];
            }
        }

        $consulta = $this->pdo->prepare(
            'SELECT a.id, a.criado_em, a.acao, a.user_id, u.nome AS utilizador, a.email,
                    a.alvo_tipo, a.alvo_id, a.ip, a.servidor, a.detalhes
             FROM auditoria AS a
             LEFT JOIN users AS u ON u.id = a.user_id'
            . ($condicoes === [] ? '' : ' WHERE ' . implode(' AND ', $condicoes))
            . ' ORDER BY a.id DESC LIMIT ' . $limite
        );
        $consulta->execute($valores);

        return array_map(static function (array $linha): array {
            $linha['id'] = (int) $linha['id'];
            $linha['user_id'] = inteiroOuNulo($linha['user_id']);
            $linha['alvo_id'] = inteiroOuNulo($linha['alvo_id']);
            $linha['detalhes'] = $linha['detalhes'] === null ? null : json_decode($linha['detalhes'], true);

            return $linha;
        }, $consulta->fetchAll());
    }
}
