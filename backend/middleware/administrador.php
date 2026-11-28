<?php

declare(strict_types=1);

function exigirAdministrador(PDO $pdo): array
{
    $utilizador = exigirAutenticacao($pdo);

    if ($utilizador['role'] !== 'admin') {
        responderErro('Não tens permissão para realizar esta operação.', 403);
    }

    return $utilizador;
}
