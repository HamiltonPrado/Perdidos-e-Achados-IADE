<?php

declare(strict_types=1);

class AutenticacaoController
{
    private PDO $pdo;
    private Utilizador $utilizadores;
    private TentativaLogin $tentativas;

    public function __construct(PDO $pdo)
    {
        $this->pdo = $pdo;
        $this->utilizadores = new Utilizador($pdo);
        $this->tentativas = new TentativaLogin($pdo);
    }

    public function entrar(): void
    {
        $dados = lerCorpoJson();

        if (!is_array($dados) || !is_string($dados['email'] ?? null) || !is_string($dados['password'] ?? null)) {
            responderErro('Envia o email e a password como texto.', 422);
        }

        $email = trim($dados['email']);
        $password = $dados['password'];

        if (!filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($email) > 150 || $password === '' || strlen($password) > 4096) {
            responderErro('Preenche um email válido e a password.', 422);
        }

        // Limite de tentativas: conta por email, quer a conta exista quer não
        // (assim a resposta não revela que emails estão registados).
        $emailNormalizado = strtolower($email);
        $espera = $this->tentativas->segundosBloqueado($emailNormalizado);

        if ($espera > 0) {
            registarAuditoria($this->pdo, 'login_bloqueado', null, email: $emailNormalizado);
            header('Retry-After: ' . $espera);
            responderErro('Demasiadas tentativas falhadas. Tenta outra vez daqui a '
                . max(1, (int) ceil($espera / 60)) . ' min.', 429);
        }

        $utilizador = $this->autenticar($email, $password);

        if ($utilizador === null) {
            $this->tentativas->registarFalha($emailNormalizado);
            registarAuditoria($this->pdo, 'login_falhado', null, email: $emailNormalizado);
            responderErro('Email ou password incorretos.', 401);
        }

        $this->tentativas->limpar($emailNormalizado);
        registarAuditoria($this->pdo, 'login', (int) $utilizador['id'], email: $emailNormalizado);

        responderJson([
            'estado' => 'ok',
            'mensagem' => 'Login efetuado.',
            'utilizador' => $utilizador,
            'csrf_token' => $this->criarSessao((int) $utilizador['id']),
        ]);
    }

    // Abre a sessão com um identificador novo (impede reutilizar um anterior ao login) e um
    // token CSRF, que o frontend envia nos pedidos que alteram dados. Devolve esse token.
    private function criarSessao(int $userId): string
    {
        try {
            iniciarSessao($this->pdo);

            if (!session_regenerate_id(true)) {
                throw new RuntimeException('Não foi possível renovar o identificador da sessão.');
            }

            $_SESSION = [
                'user_id' => $userId,
                'csrf_token' => bin2hex(random_bytes(32)),
            ];
            $csrfToken = $_SESSION['csrf_token'];

            if (!session_write_close()) {
                throw new RuntimeException('Não foi possível guardar a sessão.');
            }

            return $csrfToken;
        } catch (Throwable $erro) {
            if (session_status() === PHP_SESSION_ACTIVE) {
                session_abort();
            }

            error_log($erro->getMessage());
            responderErro('Não foi possível criar a sessão.', 503);
        }
    }

    // Devolve os dados da conta que está com sessão iniciada neste browser.
    public function utilizadorAtual(): void
    {
        $utilizador = exigirAutenticacao($this->pdo);

        responderJson([
            'estado' => 'ok',
            'utilizador' => $utilizador
        ]);
    }

    // Confirma o código de segurança CSRF recebido e faz logout da conta.
    public function sair(): void
    {
        iniciarSessao($this->pdo);

        $userId = $_SESSION['user_id'] ?? null;

        if (!is_int($userId) || $userId <= 0) {
            session_abort();

            responderErro('Não existe uma sessão autenticada.', 401);
        }

        // Confirma que o código CSRF recebido é o que foi criado no login desta sessão.
        $tokenSessao = $_SESSION['csrf_token'] ?? '';
        $tokenPedido = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';

        if (
            !is_string($tokenSessao)
            || $tokenSessao === ''
            || !hash_equals($tokenSessao, $tokenPedido)
        ) {
            session_abort();

            responderErro('Token CSRF inválido.', 403);
        }

        $parametros = session_get_cookie_params();
        $nomeCookie = session_name();

        // Apaga os dados da sessão no PHP e na base de dados, terminando o login.
        $_SESSION = [];

        if (!session_destroy()) {
            throw new RuntimeException(
                'Não foi possível eliminar a sessão.'
            );
        }

        // Pede ao browser para apagar o cookie que identificava esta sessão.
        $cookieRemovido = setcookie($nomeCookie, '', [
            'expires' => time() - 3600,
            'path' => $parametros['path'],
            'domain' => $parametros['domain'],
            'secure' => $parametros['secure'],
            'httponly' => $parametros['httponly'],
            'samesite' => $parametros['samesite'],
        ]);

        if (!$cookieRemovido) {
            throw new RuntimeException(
                'Não foi possível remover o cookie.'
            );
        }

        registarAuditoria($this->pdo, 'logout', $userId);

        responderJson([
            'estado' => 'ok',
            'mensagem' => 'Sessão terminada.'
        ]);
    }

    public function autenticar(string $email, string $password): ?array
    {
        $email = strtolower(trim($email));

        $utilizador = $this->utilizadores->procurarPorEmail($email);

        if ($utilizador === null) {
            return null;
        }

        if ((int) $utilizador['ativo'] !== 1) {
            return null;
        }

        if (!password_verify($password, $utilizador['password_hash'])) {
            return null;
        }

        return Utilizador::paraResposta($utilizador);
    }
}
