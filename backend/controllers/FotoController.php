<?php

declare(strict_types=1);

// Fotografias dos artigos: adicionar, listar, mostrar a imagem e remover.
class FotoController
{
    private PDO $pdo;
    private Item $artigos;
    private FotoItem $fotografias;
    private TarefaIa $filaIa;

    public function __construct(PDO $pdo)
    {
        $this->pdo = $pdo;
        $this->artigos = new Item($pdo);
        $this->fotografias = new FotoItem($pdo);
        $this->filaIa = new TarefaIa($pdo);
    }

    // Adiciona uma fotografia a um artigo ativo (POST /api/items/{id}/photos).
    public function adicionar(int $itemId): void
    {
        $utilizador = exigirAutenticacao($this->pdo);
        exigirCsrf();

        // Verifica a fotografia antes de iniciar as alterações na base de dados.
        $foto = FotoValidator::lerFotografia();

        try {
            $this->pdo->beginTransaction();

            $artigo = $this->bloquearArtigoParaFotos(
                $itemId,
                $utilizador,
                'Artigo não encontrado.',
                'Só é possível adicionar fotografias a artigos ativos.'
            );

            $fotoId = $this->fotografias->criar($itemId, $foto['mime'], $foto['dados']);
            $this->pedirNovaAnalise($artigo);

            $this->pdo->commit();
        } catch (Throwable $erro) {
            falhaNaTransacao($this->pdo, $erro);
        }

        responderJson([
            'estado' => 'ok',
            'mensagem' => 'Fotografia adicionada.',
            'foto' => [
                'id' => $fotoId,
                'item_id' => $itemId,
                'mime' => $foto['mime'],
            ],
        ], 201);
    }

    // Lista as fotografias de um artigo acessível ao utilizador.
    public function listar(int $itemId): void
    {
        $utilizador = exigirAutenticacao($this->pdo);

        $artigo = $this->artigos->procurarPorId($itemId);

        if (!$this->podeConsultarArtigo($artigo, $utilizador)) {
            responderErro('Artigo não encontrado.', 404);
        }

        $fotos = $this->fotografias->listarPorArtigo($itemId);

        responderJson([
            'estado' => 'ok',
            'fotos' => $fotos
        ]);
    }

    // Mostra a imagem apenas a quem tem permissão para consultar o artigo.
    public function mostrar(int $id): void
    {
        $utilizador = exigirAutenticacao($this->pdo);

        $foto = $this->fotografias->procurarPorId($id);

        if ($foto === null) {
            responderErro('Fotografia não encontrada.', 404);
        }

        $artigo = $this->artigos->procurarPorId(
            (int) $foto['item_id']
        );

        if (!$this->podeConsultarArtigo($artigo, $utilizador)) {
            responderErro('Fotografia não encontrada.', 404);
        }

        // Indica ao browser que a resposta é uma imagem, em vez de texto JSON.
        http_response_code(200);
        header('Content-Type: ' . $foto['mime']);
        header('Content-Disposition: inline');
        header('Cache-Control: private, no-store');
        header('X-Content-Type-Options: nosniff');

        echo $foto['dados'];
        exit;
    }

    // Remove uma fotografia de um artigo ativo (DELETE /api/photos/{id}).
    public function apagar(int $id): void
    {
        $utilizador = exigirAutenticacao($this->pdo);
        exigirCsrf();

        $foto = $this->fotografias->procurarPorId($id)
            ?? responderErro('Fotografia não encontrada.', 404);

        $itemId = (int) $foto['item_id'];

        try {
            $this->pdo->beginTransaction();

            $artigo = $this->bloquearArtigoParaFotos(
                $itemId,
                $utilizador,
                'Fotografia não encontrada.',
                'Só é possível remover fotografias de artigos ativos.'
            );

            // Se outra operação já apagou esta fotografia, não regista uma segunda remoção.
            if (!$this->fotografias->apagar($id, $itemId)) {
                throw new DomainException('Fotografia não encontrada.', 404);
            }

            $this->pedirNovaAnalise($artigo);

            $this->pdo->commit();
        } catch (Throwable $erro) {
            falhaNaTransacao($this->pdo, $erro);
        }

        responderJson([
            'estado' => 'ok',
            'mensagem' => 'Fotografia removida.',
            'foto' => [
                'id' => $id,
                'item_id' => $itemId,
            ],
        ]);
    }

    // Dentro da transação: bloqueia o artigo enquanto as fotos mudam e confirma que quem pede
    // pode mexer nelas e que o artigo está ativo. Para quem não pode, responde como se o artigo
    // não existisse ($erroNaoEncontrado), para não revelar artigos de outras pessoas.
    private function bloquearArtigoParaFotos(
        int $itemId,
        array $utilizador,
        string $erroNaoEncontrado,
        string $erroInativo
    ): array {
        $artigo = $this->artigos->procurarParaAtualizacao($itemId);

        if ($artigo === null || !self::podeAlterarFotos($artigo, $utilizador)) {
            throw new DomainException($erroNaoEncontrado, 404);
        }

        if ($artigo['estado'] !== 'ativo') {
            throw new DomainException($erroInativo, 409);
        }

        return $artigo;
    }

    // A equipa pode mudar as fotos de qualquer artigo. O autor, as das suas procuras e as dos
    // achados que registou e ainda não entregou na receção.
    private static function podeAlterarFotos(array $artigo, array $utilizador): bool
    {
        if ($utilizador['role'] === 'admin') {
            return true;
        }

        return (int) $artigo['user_id'] === (int) $utilizador['id']
            && ($artigo['tipo'] === 'lost' || $artigo['estado_recepcao'] === 'por_entregar');
    }

    // As fotos mudaram: a IA tem de voltar a comparar o artigo. Achados que ainda não chegaram à
    // receção ficam só marcados como pendentes; a análise é agendada quando a receção os confirmar.
    private function pedirNovaAnalise(array $artigo): void
    {
        $itemId = (int) $artigo['id'];

        $this->artigos->marcarAnalisePendente($itemId);

        if ($artigo['tipo'] === 'lost' || $artigo['estado_recepcao'] === 'na_recepcao') {
            $this->filaIa->agendar($itemId, (int) $artigo['versao'] + 1);
        }
    }

    // Permite consultar a foto ao autor, à equipa e a quem pode ver o artigo no catálogo.
    private function podeConsultarArtigo(
        ?array $artigo,
        array $utilizador
    ): bool {
        if ($artigo === null) {
            return false;
        }

        $eAutor =
            (int) $artigo['user_id'] === (int) $utilizador['id'];

        $eAdministrador = $utilizador['role'] === 'admin';

        $eArtigoDisponivel =
            $artigo['estado'] === 'ativo'
            && (
                $artigo['tipo'] === 'lost'
                || (
                    $artigo['tipo'] === 'found'
                    && $artigo['estado_recepcao'] === 'na_recepcao'
                )
            );

        return $eAutor || $eAdministrador || $eArtigoDisponivel;
    }
}
