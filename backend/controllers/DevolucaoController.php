<?php

declare(strict_types=1);

class DevolucaoController
{
    use DevolucaoManual;
    use DevolucaoPorCodigo;

    private PDO $pdo;
    private Item $artigos;
    private Utilizador $utilizadores;
    private Devolucao $devolucoes;
    private Correspondencia $correspondencias;
    private PedidoLevantamento $pedidosLevantamento;
    private Notificacao $notificacoes;

    public function __construct(PDO $pdo)
    {
        $this->pdo = $pdo;
        $this->artigos = new Item($pdo);
        $this->utilizadores = new Utilizador($pdo);
        $this->devolucoes = new Devolucao($pdo);
        $this->correspondencias = new Correspondencia($pdo);
        $this->pedidosLevantamento = new PedidoLevantamento($pdo);
        $this->notificacoes = new Notificacao($pdo);
    }

    // Impede outras operações de alterarem os artigos enquanto prepara a entrega.
    private function bloquearArtigos(
        int $achadoId,
        ?int $perdidoId
    ): array {
        if ($perdidoId === $achadoId) {
            throw new DomainException(
                'O perdido e o achado devem ser artigos diferentes.',
                422
            );
        }

        $ids = [$achadoId];

        if ($perdidoId !== null) {
            $ids[] = $perdidoId;
        }

        // Bloqueia os artigos por ordem do ID para reduzir conflitos
        // quando duas entregas são processadas ao mesmo tempo.
        sort($ids, SORT_NUMERIC);

        $artigos = [];

        foreach ($ids as $id) {
            $artigo = $this->artigos->procurarParaAtualizacao($id);

            if ($artigo === null) {
                throw new DomainException(
                    'Um dos artigos indicados não foi encontrado.',
                    404
                );
            }

            $artigos[$id] = $artigo;
        }

        return $artigos;
    }

    // Permite à equipa consultar o histórico de devoluções.
    public function listarTodos(): void
    {
        exigirAdministrador($this->pdo);

        $devolucoes = $this->devolucoes->listarTodos();

        responderJson([
            'estado' => 'ok',
            'devolucoes' => $devolucoes
        ]);
    }

}
