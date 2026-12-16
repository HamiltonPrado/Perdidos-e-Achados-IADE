<?php

declare(strict_types=1);

// Reclamações: o aluno diz que um achado é dele e responde à pergunta secreta; a equipa aprova
// ou recusa, e pode reabrir uma recusa. Cada uma destas ações está no seu trait.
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

    // Dentro da transação: bloqueia os artigos da reclamação (por ordem do ID) e depois a própria
    // reclamação, e confirma que esta continua ligada aos mesmos artigos que se leram antes.
    // Devolve [reclamação, [id => artigo]].
    private function bloquearReclamacao(int $id, int $achadoId, ?int $perdidoId): array
    {
        $ids = $perdidoId === null ? [$achadoId] : [$achadoId, $perdidoId];
        $artigos = $this->artigos->bloquearPorOrdem($ids);

        $reclamacao = $this->reclamacoes->procurarPorId($id, true);

        if ($reclamacao === null) {
            throw new DomainException('Reclamação não encontrada.', 404);
        }

        if (
            (int) $reclamacao['item_achado_id'] !== $achadoId
            || inteiroOuNulo($reclamacao['item_perdido_id']) !== $perdidoId
        ) {
            throw new DomainException('A reclamação foi alterada. Atualiza os dados.', 409);
        }

        return [$reclamacao, $artigos];
    }
}
