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

// O browser chegou por HTTPS? A API está atrás de dois nginx: o nginx-front recebe o HTTPS e
// passa o pedido por HTTP na rede interna do Docker, indicando o protocolo original em
// X-Forwarded-Proto. Só os nginx chegam à API, por isso este cabeçalho é de confiança.
function pedidoPorHttps(): bool
{
    if (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') {
        return true;
    }

    return strtolower($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https';
}

// IP do browser: o primeiro endereço de X-Forwarded-For (posto pelo nginx-front); sem ele,
// o endereço de quem ligou à API.
function ipDoCliente(): string
{
    $primeiro = trim(explode(',', $_SERVER['HTTP_X_FORWARDED_FOR'] ?? '')[0]);

    return filter_var($primeiro, FILTER_VALIDATE_IP) ? $primeiro : ($_SERVER['REMOTE_ADDR'] ?? '');
}
