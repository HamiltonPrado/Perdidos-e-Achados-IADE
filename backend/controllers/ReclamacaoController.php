<?php

declare(strict_types=1);

class ReclamacaoController
{
    use ReclamacaoCriacao;
    use ReclamacaoDecisao;
    use ReclamacaoReabertura;

    private PDO $pdo;
    private Item $artigos;
    private Reclamacao $reclamacoes;
    private Notificacao $notificacoes;

    public function __construct(PDO $pdo)
    {
        $this->pdo = $pdo;
        $this->artigos = new Item($pdo);
        $this->reclamacoes = new Reclamacao($pdo);
        $this->notificacoes = new Notificacao($pdo);
    }

    // A resposta esperada só é apresentada à equipa administradora.
    public function listarTodos(): void
    {
        exigirAdministrador($this->pdo);

        header('Cache-Control: private, no-store');

        $reclamacoes = $this->reclamacoes->listarParaEquipa();

        responderJson([
            'estado' => 'ok',
            'reclamacoes' => $reclamacoes,
        ]);
    }
    // Devolve as reclamações do utilizador autenticado.
    public function listarMinhas(): void
    {
        $utilizador = exigirAutenticacao($this->pdo);

        header('Cache-Control: private, no-store');

        $reclamacoes = $this->reclamacoes->listarPorUtilizador(
            (int) $utilizador['id']
        );

        responderJson([
            'estado' => 'ok',
            'reclamacoes' => $reclamacoes,
        ]);
    }

}
