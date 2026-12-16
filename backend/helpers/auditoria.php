<?php

declare(strict_types=1);

// Registo de auditoria: guarda quem fez o quê, quando e de onde, em dois sítios independentes:
//  1. na tabela `auditoria` (replicada pelos 3 nós do Galera; os triggers não deixam alterar
//     nem apagar linhas);
//  2. nos logs do contentor da API (uma linha JSON começada por «AUDITORIA»), que ficam fora da
//     base de dados: mesmo quem tivesse acesso à BD não apagava esta cópia.
//
// Dentro de uma transação, o registo faz parte dela: a ação e o registo ficam os dois guardados
// ou nenhum. Por isso chama-se mesmo antes do commit(). Fora de uma transação (ex.: login falhado),
// uma falha ao gravar não impede a resposta ao utilizador, mas fica escrita nos logs.
function registarAuditoria(
    PDO $pdo,
    string $acao,
    ?int $userId,
    ?string $alvoTipo = null,
    ?int $alvoId = null,
    array $detalhes = [],
    ?string $email = null
): void {
    $registo = [
        'acao' => $acao,
        'user_id' => $userId,
        'email' => $email,
        'alvo_tipo' => $alvoTipo,
        'alvo_id' => $alvoId,
        'ip' => ipDoCliente(),
        'servidor' => gethostname() ?: null,
        'detalhes' => $detalhes === [] ? null : json_encode($detalhes, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR),
    ];

    error_log('AUDITORIA ' . json_encode(
        ['em' => date('c')] + array_filter($registo, fn ($valor) => $valor !== null),
        JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES
    ));

    try {
        $pdo->prepare(
            'INSERT INTO auditoria (acao, user_id, email, alvo_tipo, alvo_id, ip, servidor, detalhes)
             VALUES (:acao, :user_id, :email, :alvo_tipo, :alvo_id, :ip, :servidor, :detalhes)'
        )->execute($registo);
    } catch (PDOException $erro) {
        if ($pdo->inTransaction()) {
            throw $erro;
        }

        error_log('AUDITORIA não gravada na base de dados: ' . $erro->getMessage());
    }
}
