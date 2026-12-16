<?php

declare(strict_types=1);

class FotoValidator
{
    private const TAMANHO_MAXIMO = 2 * 1024 * 1024; // 2 MiB

    // Valida a fotografia enviada no campo "foto".
    public static function lerFotografia(): array
    {
        $ficheiro = $_FILES['foto'] ?? null;

        if (!is_array($ficheiro) || !is_int($ficheiro['error'] ?? null)) {
            responderErro('Envia uma fotografia no campo foto.', 422);
        }

        self::verificarEnvio($ficheiro['error']);

        // Confirma que o ficheiro foi mesmo enviado neste pedido (e não é outro caminho do servidor).
        $caminho = $ficheiro['tmp_name'] ?? null;

        if (!is_string($caminho) || !is_uploaded_file($caminho)) {
            responderErro('O ficheiro enviado não é válido.', 422);
        }

        $tamanho = filesize($caminho);

        if ($tamanho === false) {
            throw new RuntimeException('Não foi possível verificar o tamanho da fotografia.');
        }

        if ($tamanho === 0) {
            responderErro('A fotografia está vazia.', 422);
        }

        if ($tamanho > self::TAMANHO_MAXIMO) {
            responderErro('A fotografia deve ter, no máximo, 2 MB.', 413);
        }

        // Verifica o conteúdo do ficheiro; a extensão do nome não chega.
        $mime = (new finfo(FILEINFO_MIME_TYPE))->file($caminho);

        if (!in_array($mime, ['image/jpeg', 'image/png'], true)) {
            responderErro('Apenas são permitidas imagens JPEG ou PNG.', 422);
        }

        $dados = file_get_contents($caminho);

        if ($dados === false) {
            throw new RuntimeException('Não foi possível ler a fotografia.');
        }

        return ['mime' => $mime, 'dados' => $dados];
    }

    // Traduz o código de erro do envio (UPLOAD_ERR_*) numa resposta para o utilizador.
    private static function verificarEnvio(int $erro): void
    {
        match ($erro) {
            UPLOAD_ERR_OK => null,
            UPLOAD_ERR_NO_FILE => responderErro('Seleciona uma fotografia.', 422),
            UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE => responderErro('A fotografia ultrapassa o tamanho permitido.', 413),
            UPLOAD_ERR_PARTIAL => responderErro('O envio da fotografia ficou incompleto.', 400),
            default => throw new RuntimeException('Falha ao receber a fotografia. Código: ' . $erro),
        };
    }
}
