<?php

declare(strict_types=1);

// Compara o X-CSRF-Token recebido com o código guardado no login.
// Se não corresponderem, impede a alteração pedida à API.
function exigirCsrf(): void
{
    $tokenSessao = $_SESSION['csrf_token'] ?? '';
    $tokenPedido = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';

    if (
        !is_string($tokenSessao)
        || $tokenSessao === ''
        || !hash_equals($tokenSessao, $tokenPedido)
    ) {
        responderErro('Token CSRF inválido.', 403);
    }
}
