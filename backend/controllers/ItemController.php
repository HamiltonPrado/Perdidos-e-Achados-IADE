<?php

declare(strict_types=1);

// Artigos vistos pelos alunos. As procuras (perdidos) e os achados estão cada um no seu trait;
// aqui ficam as consultas comuns: os registos do próprio aluno e o detalhe de um artigo.
class ItemController
{
    use ItemPerdidos;
    use ItemAchados;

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

        $artigo = $this->artigos->procurarPorId($id);

        if ($artigo === null) {
            responderErro('Artigo não encontrado.', 404);
        }

        $pertenceAoUtilizador =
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

        if (
            !$pertenceAoUtilizador
            && !$eAdministrador
                       && !$eArtigoDisponivel
        ) {
            responderErro('Artigo não encontrado.', 404);
        }

        // Seleciona os campos que um aluno pode consultar, deixando de fora os dados internos.
        if (!$pertenceAoUtilizador && !$eAdministrador) {
            $camposVisiveis = array_flip([
                'id',
                'referencia',
                'tipo',
                'titulo',
                'descricao',
                'category_id',
                'categoria',
                'location_id',
                'local',
                'ponto_recolha_id',
                'ponto_recolha',
                'data_ocorrencia',
                'estado',
                'estado_recepcao',
                'pergunta_secreta',
                'criado_em',
                'atualizado_em',

            ]);

            $artigo = array_intersect_key(
                $artigo,
                $camposVisiveis
            );
        }

        responderJson([
            'estado' => 'ok',
            'artigo' => $artigo,
        ]);
    }
}
