<?php

declare(strict_types=1);

// GET /api/admin/audit — consulta do registo de auditoria, só para a equipa.
class AuditoriaController
{
    private const LIMITE_MAXIMO = 200;

    public function __construct(private PDO $pdo)
    {
    }

    public function listar(): void
    {
        exigirAdministrador($this->pdo);

        header('Cache-Control: private, no-store');

        $filtros = [];

        if (isset($_GET['acao'])) {
            if (!is_string($_GET['acao']) || preg_match('/\A[a-z_]{1,50}\z/', $_GET['acao']) !== 1) {
                responderErro('Indica uma ação válida (ex.: login_falhado).', 422);
            }

            $filtros['acao'] = $_GET['acao'];
        }

        foreach (['utilizador' => 'user_id', 'antes_de' => 'antes_de'] as $parametro => $campo) {
            if (isset($_GET[$parametro])) {
                $valor = filter_var($_GET[$parametro], FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
                if ($valor === false) {
                    responderErro("O parâmetro $parametro deve ser um número inteiro positivo.", 422);
                }

                $filtros[$campo] = $valor;
            }
        }

        $limite = filter_var($_GET['limite'] ?? 50, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1, 'max_range' => self::LIMITE_MAXIMO]])
            ?: responderErro('O limite deve estar entre 1 e ' . self::LIMITE_MAXIMO . '.', 422);

        responderJson([
            'estado' => 'ok',
            'registos' => (new Auditoria($this->pdo))->listar($filtros, $limite),
        ]);
    }
}
