<?php

declare(strict_types=1);

// Procura a rota com este método e caminho e chama a ação. Nos caminhos, {id} é um inteiro
// positivo (ex.: /api/items/{id}) e {codigo} é um código de levantamento (texto sem «/»).
// Cada rota: [método, caminho, ação, mensagem se o {id} não for um inteiro válido].
// A ação é [Controller::class, 'método'] (o controller recebe a ligação à BD) ou uma função.
function encaminhar(array $rotas, string $metodo, string $caminho): void
{
    foreach ($rotas as $rota) {
        [$verbo, $modelo, $acao] = $rota;

        if ($verbo !== $metodo) {
            continue;
        }

        $padrao = strtr(preg_quote($modelo, '#'), [
            '\{id\}' => '([1-9][0-9]*)',
            '\{codigo\}' => '([^/]+)',
        ]);

        if (preg_match('#\A' . $padrao . '\z#', $caminho, $partes) !== 1) {
            continue;
        }

        $argumentos = [];

        if (str_contains($modelo, '{id}')) {
            // A regex garante só dígitos; o filter_var recusa números grandes demais para um int.
            $id = filter_var($partes[1], FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);

            if ($id === false) {
                responderErro($rota[3], 404);
            }

            $argumentos[] = $id;
        } elseif (str_contains($modelo, '{codigo}')) {
            $argumentos[] = rawurldecode($partes[1]);
        }

        if (is_array($acao)) {
            [$classe, $funcao] = $acao;
            (new $classe(obterLigacao()))->$funcao(...$argumentos);
        } else {
            $acao(...$argumentos);
        }

        break;   // as ações respondem e terminam o pedido; se alguma não o fizer, segue para o 404
    }

    responderErro('Rota não encontrada.', 404);
}
