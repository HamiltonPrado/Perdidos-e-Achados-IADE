<?php

declare(strict_types=1);

// Artigos vistos pelos alunos. As procuras (perdidos) e os achados estão cada um no seu trait;
// aqui ficam as consultas comuns: os registos do próprio aluno e o detalhe de um artigo.
class ItemController
{
    use ItemPerdidos;
    use ItemAchados;

    // O que um aluno vê de um artigo que não é seu (sem resposta esperada, prateleira, notas…).
    private const CAMPOS_PUBLICOS = [
        'id', 'referencia', 'tipo', 'titulo', 'descricao', 'category_id', 'categoria',
        'location_id', 'local', 'ponto_recolha_id', 'ponto_recolha', 'data_ocorrencia',
        'estado', 'estado_recepcao', 'pergunta_secreta', 'criado_em', 'atualizado_em',
    ];

    private PDO $pdo;
    private Item $artigos;
    private TarefaIa $filaIa;

    public function __construct(PDO $pdo)
    {
        $this->pdo = $pdo;
        $this->artigos = new Item($pdo);
        $this->filaIa = new TarefaIa($pdo);
    }

    // Devolve os artigos pertencentes ao utilizador autenticado.
    public function listarMeus(): void
    {
        $utilizador = exigirAutenticacao($this->pdo);

        $artigos = $this->artigos->listarPorUtilizador(
            $utilizador['id']
        );

        responderJson([
            'estado' => 'ok',
            'artigos' => $artigos
        ]);
    }

    // Devolve o detalhe respeitando as permissões de consulta.
    public function mostrar(int $id): void
    {
        $utilizador = exigirAutenticacao($this->pdo);

        $artigo = $this->artigos->procurarPorId($id)
            ?? responderErro('Artigo não encontrado.', 404);

        $temAcessoTotal = (int) $artigo['user_id'] === (int) $utilizador['id']
            || $utilizador['role'] === 'admin';

        if (!$temAcessoTotal && !Item::visivelParaTodos($artigo)) {
            responderErro('Artigo não encontrado.', 404);
        }

        // Os outros alunos só veem os campos públicos, sem os dados internos.
        if (!$temAcessoTotal) {
            $artigo = array_intersect_key($artigo, array_flip(self::CAMPOS_PUBLICOS));
        }

        responderJson([
            'estado' => 'ok',
            'artigo' => $artigo,
        ]);
    }
}
