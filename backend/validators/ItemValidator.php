<?php

declare(strict_types=1);

class ItemValidator
{
    // Lê o JSON e valida os dados necessários para registar um artigo.
    public static function lerDadosArtigo(
        bool $exigirPontoRecolha = false,
        bool $exigirVerificacao = false,
        bool $permitirDadosStock = false
    ): array {
        $dados = lerCorpoJson();

        // Campos obrigatórios e o tipo certo: textos como texto e IDs como números inteiros.
        $temCampos = is_array($dados)
            && is_string($dados['titulo'] ?? null)
            && is_string($dados['descricao'] ?? null)
            && is_int($dados['category_id'] ?? null)
            && is_int($dados['location_id'] ?? null)
            && is_string($dados['data_ocorrencia'] ?? null);

        if (!$temCampos) {
            responderErro('Envia título, descrição, categoria, local e data. Os identificadores devem ser números inteiros.', 422);
        }

        $titulo = trim($dados['titulo']);
        $descricao = trim($dados['descricao']);

        if (preg_match('/\A[^\r\n]{1,150}\z/u', $titulo) !== 1 || preg_match('/\A.{1,5000}\z/us', $descricao) !== 1) {
            responderErro('O título deve ter entre 1 e 150 caracteres e a descrição entre 1 e 5000.', 422);
        }

        if ($dados['category_id'] <= 0 || $dados['location_id'] <= 0) {
            responderErro('Seleciona uma categoria e um local válidos.', 422);
        }

        $pontoRecolha = $dados['ponto_recolha_id'] ?? null;

        if ($exigirPontoRecolha && (!is_int($pontoRecolha) || $pontoRecolha <= 0)) {
            responderErro('Seleciona um ponto de recolha válido.', 422);
        }

        // Entrega ao controller apenas os campos autorizados que passaram nas verificações.
        return array_merge([
            'titulo' => $titulo,
            'descricao' => $descricao,
            'category_id' => $dados['category_id'],
            'location_id' => $dados['location_id'],
            'data_ocorrencia' => self::validarData($dados['data_ocorrencia']),
            'ponto_recolha_id' => $exigirPontoRecolha ? $pontoRecolha : null,
        ],
            $exigirVerificacao ? VerificacaoValidator::validar($dados) : [],
            $permitirDadosStock ? StockValidator::validar($dados) : []
        );
    }

    // Aceita só AAAA-MM-DD de uma data que existe, desde 1000-01-01 e não futura (hora de Lisboa).
    private static function validarData(string $texto): string
    {
        if (preg_match('/\A[0-9]{4}-[0-9]{2}-[0-9]{2}\z/', $texto) !== 1) {
            responderErro('A data deve usar o formato AAAA-MM-DD.', 422);
        }

        $fuso = new DateTimeZone('Europe/Lisbon');
        $data = DateTimeImmutable::createFromFormat('!Y-m-d', $texto, $fuso);

        // format() apanha datas impossíveis como 2026-02-30, que o PHP passaria para março.
        if ($data === false || $data->format('Y-m-d') !== $texto || $texto < '1000-01-01' || $data > new DateTimeImmutable('today', $fuso)) {
            responderErro('Indica uma data válida que não seja futura.', 422);
        }

        return $texto;
    }
}
