<?php

declare(strict_types=1);

// Lê o corpo de um pedido JSON. Responde 415 se o Content-Type não for application/json
// e 400 se o JSON for inválido. Devolve o valor lido (normalmente um array; quem chama
// confirma o formato e os campos).
function lerCorpoJson(): mixed
{
    $tipoConteudo = strtolower(trim(explode(';', $_SERVER['CONTENT_TYPE'] ?? '')[0]));

    if ($tipoConteudo !== 'application/json') {
        responderErro('O pedido deve usar Content-Type: application/json.', 415);
    }

    try {
        return json_decode(file_get_contents('php://input'), true, 32, JSON_THROW_ON_ERROR);
    } catch (JsonException) {
        responderErro('O JSON enviado é inválido.', 400);
    }
}

// Texto opcional (ex.: observações): null se não vier ou vier vazio. Responde 422 com
// $erroTipo se não for texto e com $erroTamanho se passar de $maximo caracteres.
function textoOpcional(mixed $valor, string $erroTipo, string $erroTamanho, int $maximo = 1000): ?string
{
    if ($valor === null) {
        return null;
    }

    if (!is_string($valor)) {
        responderErro($erroTipo, 422);
    }

    $valor = trim($valor);

    if (preg_match('/\A.{0,' . $maximo . '}\z/us', $valor) !== 1) {
        responderErro($erroTamanho, 422);
    }

    return $valor === '' ? null : $valor;
}
