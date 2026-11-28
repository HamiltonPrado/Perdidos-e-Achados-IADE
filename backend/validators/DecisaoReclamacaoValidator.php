<?php

declare(strict_types=1);

class DecisaoReclamacaoValidator
{
    public static function lerDados(): array
    {
        $dados = lerCorpoJson();

        if (
            !is_array($dados)
            || !isset($dados['estado'])
            || !is_string($dados['estado'])
            || !in_array($dados['estado'], ['aprovada', 'recusada'], true)
        ) {
            responderErro('O estado deve ser aprovada ou recusada.', 422);
        }

        $motivo = textoOpcional(
            $dados['motivo_decisao'] ?? null,
            'O motivo da decisão deve ser texto.',
            'O motivo pode ter no máximo 1000 caracteres.'
        );

        if ($dados['estado'] === 'recusada' && $motivo === null) {
            responderErro('Indica o motivo da recusa.', 422);
        }

        return [
            'estado' => $dados['estado'],
            'motivo_decisao' => $motivo,
        ];
    }
}
