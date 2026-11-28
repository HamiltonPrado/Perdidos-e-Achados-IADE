<?php

declare(strict_types=1);

function exigirAutenticacao(PDO $pdo): array
{
    iniciarSessao($pdo);

    $userId = $_SESSION['user_id'] ?? null;

    if (!is_int($userId) || $userId <= 0) {
        session_abort();

        responderErro('Não existe uma sessão autenticada.', 401);
    }

    $model = new Utilizador($pdo);

    $utilizador = $model->procurarPorId($userId);

    if (
        $utilizador === null
        || (int) $utilizador['ativo'] !== 1
    ) {
        $_SESSION = [];
        session_destroy();

        responderErro('A sessão deixou de ser válida.', 401);
    }

    if (!session_write_close()) {
        throw new RuntimeException(
            'Não foi possível atualizar a sessão.'
        );
    }

    return Utilizador::paraResposta($utilizador);
}
