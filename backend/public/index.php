<?php

declare(strict_types=1);

// Funções partilhadas: respostas, leitura do pedido, sessão, ligação à BD, rotas e
// verificações de acesso (autenticação, equipa, CSRF). São poucas e pequenas: carregam-se já.
foreach (['helpers', 'middleware'] as $pasta) {
    foreach (glob(__DIR__ . "/../$pasta/*.php") as $ficheiro) {
        require_once $ficheiro;
    }
}

// Classes (controllers, models, validators e traits): cada uma está num ficheiro com o
// mesmo nome e só é carregada quando é usada pela primeira vez.
spl_autoload_register(function (string $classe): void {
    foreach (['controllers', 'models', 'validators', 'helpers'] as $pasta) {
        // Na própria pasta ou numa subpasta (ex.: controllers/artigos, models/item).
        $ficheiros = array_merge(
            glob(__DIR__ . "/../$pasta/$classe.php"),
            glob(__DIR__ . "/../$pasta/*/$classe.php")
        );

        if ($ficheiros) {
            require_once $ficheiros[0];
            return;
        }
    }
});

header('Content-Type: application/json; charset=utf-8');

$metodo = $_SERVER['REQUEST_METHOD'];

$caminho = parse_url(
    $_SERVER['REQUEST_URI'],
    PHP_URL_PATH
);

try {
    require __DIR__ . '/../routes/api.php';
} catch (Throwable $erro) {
    // Cancela alterações pendentes na sessão se o pedido falhar.
    if (session_status() === PHP_SESSION_ACTIVE) {
        session_abort();
    }

    // Guarda o detalhe no terminal/log do servidor.
    error_log($erro->getMessage());

    // Envia uma resposta comum, sem expor detalhes internos.
    if ($erro instanceof PDOException) {
        responderErro('Não foi possível aceder à base de dados.', 503);
    }

    responderErro('Erro interno do servidor.', 500);
}
