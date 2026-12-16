<?php

declare(strict_types=1);

// Devoluções: a entrega de um achado ao dono, feita pela equipa na receção.
// Há duas formas de chegar aqui (cada uma no seu trait), que terminam da mesma maneira
// (concluirEntrega):
//   - DevolucaoManual: a equipa escolhe o aluno ao balcão;
//   - DevolucaoPorCodigo: o aluno mostra o código de levantamento de uma reclamação aprovada.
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

    // Permite à equipa consultar o histórico de devoluções.
    public function listarTodos(): void
    {
        exigirAdministrador($this->pdo);

        responderJson([
            'estado' => 'ok',
            'devolucoes' => $this->devolucoes->listarTodos(),
        ]);
    }

    // Impede outras operações de alterarem o achado (e o perdido, se houver) enquanto
    // prepara a entrega. Devolve [id => artigo].
    private function bloquearArtigos(int $achadoId, ?int $perdidoId): array
    {
        if ($perdidoId === $achadoId) {
            throw new DomainException('O perdido e o achado devem ser artigos diferentes.', 422);
        }

        $ids = $perdidoId === null ? [$achadoId] : [$achadoId, $perdidoId];

        return $this->artigos->bloquearPorOrdem($ids, 'Um dos artigos indicados não foi encontrado.');
    }

    // Últimos passos de qualquer entrega, dentro da transação já aberta:
    // regista a devolução, marca os artigos como devolvidos, fecha a sugestão da IA (se houver),
    // cancela os outros códigos de levantamento e passa as notificações do objeto ao histórico.
    // $entrega: item_achado_id, item_perdido_id, match_id, recebido_por, ponto_recolha_id.
    // Devolve o ID da devolução.
    private function concluirEntrega(int $adminId, array $entrega, ?int $pedidoUtilizadoId = null): int
    {
        $achadoId = $entrega['item_achado_id'];
        $perdidoId = $entrega['item_perdido_id'];
        $matchId = $entrega['match_id'];

        $devolucaoId = $this->devolucoes->criar($adminId, $entrega);

        if (!$this->artigos->marcarDevolvido($achadoId)) {
            throw new DomainException('Não foi possível atualizar o estado do achado.', 409);
        }

        if ($perdidoId !== null && !$this->artigos->marcarDevolvido($perdidoId)) {
            throw new DomainException('Não foi possível atualizar o estado do perdido.', 409);
        }

        if ($matchId !== null && !$this->correspondencias->concluir($matchId)) {
            throw new DomainException('Não foi possível concluir a correspondência.', 409);
        }

        $this->pedidosLevantamento->cancelarOutrosPedidos($achadoId, $perdidoId, $pedidoUtilizadoId);
        $this->notificacoes->arquivarPorAchado($achadoId);

        return $devolucaoId;
    }
}
