<?php

declare(strict_types=1);

class RecepcaoValidator
{
    public static function lerDados(): array
    {
        $dados = lerCorpoJson();

        if (
            !is_array($dados)
            || !isset(
                $dados['ponto_recolha_id'],
                $dados['localizacao_stock']
            )
            || !is_int($dados['ponto_recolha_id'])
            || $dados['ponto_recolha_id'] <= 0
            || !is_string($dados['localizacao_stock'])
        ) {
            responderErro('Indica um ponto de recolha válido '
                . 'e a localização física do objeto.', 422);
        }

        $localizacao = trim($dados['localizacao_stock']);

        if (preg_match('/\A[^\r\n]{1,100}\z/u', $localizacao) !== 1) {
            responderErro('A localização deve ter entre 1 e 100 '
                . 'caracteres, numa única linha.', 422);
        }

        $observacoes = textoOpcional(
            $dados['observacoes_internas'] ?? null,
            'As observações internas devem ser texto.',
            'As observações internas podem ter no máximo 1000 caracteres.'
        );

        // A equipa define a pergunta e a resposta ao receber o objeto.
        $verificacao = VerificacaoValidator::validar($dados);

        return array_merge([
            'ponto_recolha_id' => $dados['ponto_recolha_id'],
            'localizacao_stock' => $localizacao,
            'observacoes_internas' => $observacoes,
        ], $verificacao);
    }
}
