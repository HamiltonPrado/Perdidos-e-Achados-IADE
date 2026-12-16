<?php

declare(strict_types=1);

// Consultas de contas pela equipa da receção.
class AdminUtilizadorController
{
    private PDO $pdo;
    private Utilizador $utilizadores;

    public function __construct(PDO $pdo)
    {
        $this->pdo = $pdo;
        $this->utilizadores = new Utilizador($pdo);
    }

    // GET /api/admin/users?q=… — alunos com o texto no nome ou no email (mínimo 2 carateres).
    // Serve para escolher a quem se entrega um objeto ao balcão.
    public function pesquisar(): void
    {
        exigirAdministrador($this->pdo);

        header('Cache-Control: private, no-store');

        $texto = trim((string) ($_GET['q'] ?? ''));

        if (mb_strlen($texto) < 2) {
            responderErro('Escreve pelo menos 2 carateres do nome ou do email.', 422);
        }

        if (mb_strlen($texto) > 100) {
            responderErro('A pesquisa pode ter no máximo 100 carateres.', 422);
        }

        responderJson([
            'estado' => 'ok',
            'alunos' => $this->utilizadores->pesquisarAlunos($texto),
        ]);
    }
}
