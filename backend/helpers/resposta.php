<?php

declare(strict_types=1);

// Envia a resposta em JSON com o código HTTP indicado e termina o pedido (por isso «never»:
// o código a seguir a uma chamada nunca corre).
function responderJson(array $dados, int $codigo = 200): never
{
    http_response_code($codigo);

    header('Content-Type: application/json; charset=utf-8');

    echo json_encode($dados, JSON_UNESCAPED_UNICODE);

    exit;
}

// Resposta de erro: {"erro": "<mensagem>"} com o código HTTP indicado. Termina o pedido.
function responderErro(string $mensagem, int $codigo): never
{
    responderJson(['erro' => $mensagem], $codigo);
}
