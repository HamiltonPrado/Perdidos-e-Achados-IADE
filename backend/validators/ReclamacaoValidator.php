<?php

declare(strict_types=1);

class ReclamacaoValidator
{
    public static function lerDados(): array
    {
        $dados = lerCorpoJson();

        if (
            !is_array($dados)
            || !isset($dados['resposta'])
            || !is_string($dados['resposta'])
        ) {
            responderErro('Indica a tua resposta à pergunta secreta.', 422);
        }

        $resposta = trim($dados['resposta']);

        if (preg_match('/\A.{1,500}\z/us', $resposta) !== 1) {
            responderErro('A resposta deve ter entre 1 e 500 caracteres.', 422);
        }

        $informacao = textoOpcional(
            $dados['informacao_adicional'] ?? null,
            'A informação adicional deve ser texto.',
            'A informação adicional pode ter no máximo 1000 caracteres.'
        );

        $perdidoId = $dados['item_perdido_id'] ?? null;

        if (
            $perdidoId !== null
            && (!is_int($perdidoId) || $perdidoId <= 0)
        ) {
            responderErro('O identificador do perdido deve ser '
                . 'um número inteiro positivo.', 422);
        }

        return [
            'resposta' => $resposta,
            'informacao_adicional' => $informacao,
            'item_perdido_id' => $perdidoId,
        ];
    }
}
