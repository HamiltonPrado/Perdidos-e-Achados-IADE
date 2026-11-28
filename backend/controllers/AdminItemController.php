<?php

declare(strict_types=1);

class AdminItemController
{
    use AdminItemRececao;
    use AdminItemGestao;

    private PDO $pdo;
    private Item $artigos;

    private TarefaIa $filaIa;

    public function __construct(PDO $pdo)
    {
        $this->pdo = $pdo;
        $this->artigos = new Item($pdo);
        $this->filaIa = new TarefaIa($pdo);
    }
    // Permite à equipa administradora consultar todos os artigos.
    public function listarTodos(): void
    {
        exigirAdministrador($this->pdo);

        $artigos = $this->artigos->listarTodos();

        responderJson([
            'estado' => 'ok',
            'artigos' => $artigos
        ]);
    }

    // Devolve os dados completos de gestão à equipa.
    public function mostrar(int $id): void
    {
        exigirAdministrador($this->pdo);

        header('Cache-Control: private, no-store');

        $artigo = $this->artigos->procurarParaGestao($id);

        if ($artigo === null) {
            responderErro('Artigo não encontrado.', 404);

            return;
        }

        responderJson([
            'estado' => 'ok',
            'artigo' => $artigo,
        ]);
    }

}
