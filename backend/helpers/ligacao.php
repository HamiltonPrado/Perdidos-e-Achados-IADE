<?php

declare(strict_types=1);

// Abre a ligação à base de dados através do PDO.
// Se este pedido já abriu uma ligação, usa a mesma.
function obterLigacao(): PDO
{
    static $pdo = null;

    if ($pdo === null) {
        $pdo = require __DIR__ . '/../config/database.php';
    }

    return $pdo;
}

// Desfaz a transação em curso, se houver uma (usado nos catch, depois de uma falha).
function cancelarTransacao(PDO $pdo): void
{
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
}

// Códigos de erro do MariaDB tratados pelos controllers.
const BD_DUPLICADO = 1062;           // já existe um registo com a mesma chave única
const BD_ASSOCIACAO_INVALIDA = 1452; // a chave estrangeira aponta para um registo que não existe
const BD_BLOQUEIO_CRUZADO = 1213;    // deadlock entre duas transações
const BD_ESPERA_ESGOTADA = 1205;     // esperou demasiado por um registo bloqueado

// Código de erro do MariaDB de uma exceção (0 se não vier da base de dados).
function codigoErroBd(Throwable $erro): int
{
    return $erro instanceof PDOException
        ? (int) ($erro->errorInfo[1] ?? 0)
        : 0;
}

// Verdadeiro quando a transação falhou só por concorrência e pode ser repetida.
function eConflitoDeConcorrencia(Throwable $erro): bool
{
    return in_array(codigoErroBd($erro), [BD_BLOQUEIO_CRUZADO, BD_ESPERA_ESGOTADA], true);
}

// IDs opcionais lidos da base de dados (ex.: item_perdido_id pode ser NULL).
function inteiroOuNulo(mixed $valor): ?int
{
    return $valor === null ? null : (int) $valor;
}

// Trata uma falha dentro de uma transação e termina o pedido:
//   - desfaz a transação;
//   - DomainException (regra do negócio, ex.: «objeto já devolvido») → responde com a sua mensagem;
//   - erro do MariaDB previsto em $mensagens ([código => [mensagem, código HTTP]]) → responde com ela;
//   - qualquer outro erro é relançado (fica no registo do servidor e o cliente recebe 500).
function falhaNaTransacao(PDO $pdo, Throwable $erro, array $mensagens = []): never
{
    cancelarTransacao($pdo);

    if ($erro instanceof DomainException) {
        responderErro($erro->getMessage(), $erro->getCode());
    }

    $codigo = codigoErroBd($erro);

    if (isset($mensagens[$codigo])) {
        responderErro(...$mensagens[$codigo]);
    }

    throw $erro;
}

// Mensagem para quando duas operações mexem no mesmo registo ao mesmo tempo.
function mensagensDeConflito(string $mensagem = 'Ocorreu um conflito. Atualiza os dados e tenta novamente.'): array
{
    return [
        BD_BLOQUEIO_CRUZADO => [$mensagem, 409],
        BD_ESPERA_ESGOTADA => [$mensagem, 409],
    ];
}
