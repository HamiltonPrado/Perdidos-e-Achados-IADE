<?php

declare(strict_types=1);

// Mensagem quando o {id} do endereço não é um inteiro válido (ex.: grande demais).
const SEM_ARTIGO = 'Artigo não encontrado.';
const SEM_FOTO = 'Fotografia não encontrada.';
const SEM_NOTIFICACAO = 'Notificação não encontrada.';
const SEM_RECLAMACAO = 'Reclamação não encontrada.';

// Todas as rotas da API: [método, caminho, ação, mensagem se o {id} for inválido].
// O acesso (sessão, equipa, CSRF) é verificado dentro de cada controller.
$rotas = [
    // Saúde: o PHP, a ligação à BD e o estado de cada nó do cluster (só a equipa).
    ['GET', '/api/health', fn () => responderJson(['estado' => 'ok', 'mensagem' => 'O backend está a funcionar.'])],
    ['GET', '/api/health/database', function (): void {
        obterLigacao()->query('SELECT 1')->fetchColumn();
        responderJson(['estado' => 'ok', 'mensagem' => 'Ligação à base de dados estabelecida.']);
    }],
    ['GET', '/api/health/cluster', [EstadoBdController::class, 'cluster']],

    // Sessão e perfil
    ['POST', '/api/login', [AutenticacaoController::class, 'entrar']],
    ['GET', '/api/me', [AutenticacaoController::class, 'utilizadorAtual']],
    ['POST', '/api/logout', [AutenticacaoController::class, 'sair']],
    ['GET', '/api/admin/teste', fn () => responderJson([
        'estado' => 'ok',
        'mensagem' => 'Acesso da equipa autorizado.',
        'utilizador' => exigirAdministrador(obterLigacao()),
    ])],
    ['PATCH', '/api/me', [PerfilController::class, 'atualizar']],
    ['GET', '/api/me/photo', [PerfilController::class, 'mostrarFoto']],

    // Listas de referência
    ['GET', '/api/categories', [ReferenciaController::class, 'listarCategorias']],
    ['GET', '/api/locations', [ReferenciaController::class, 'listarLocais']],
    ['GET', '/api/collection-points', [ReferenciaController::class, 'listarPontosRecolha']],

    // Artigos (aluno)
    ['POST', '/api/items/lost', [ItemController::class, 'criarPerdido']],
    ['POST', '/api/items/found', [ItemController::class, 'criarAchado']],
    ['GET', '/api/items/found', [ItemController::class, 'listarAchados']],
    ['GET', '/api/items/mine', [ItemController::class, 'listarMeus']],
    ['GET', '/api/items/{id}', [ItemController::class, 'mostrar'], SEM_ARTIGO],
    ['PATCH', '/api/items/{id}/resolve', [ItemController::class, 'resolver'], SEM_ARTIGO],
    ['GET', '/api/items/{id}/matches', [ItemController::class, 'sugestoes'], SEM_ARTIGO],
    ['GET', '/api/items/lost', [ItemController::class, 'listarPerdidos']],

    // Artigos (equipa da receção)
    ['GET', '/api/admin/items', [AdminItemController::class, 'listarTodos']],
    ['POST', '/api/admin/items/found', [AdminItemController::class, 'criarAchado']],
    ['PATCH', '/api/admin/items/{id}/archive', [AdminItemController::class, 'arquivar'], SEM_ARTIGO],
    ['PUT', '/api/admin/items/{id}', [AdminItemController::class, 'atualizar'], SEM_ARTIGO],
    ['POST', '/api/admin/items/{id}/receive', [AdminItemController::class, 'confirmarEntrada'], SEM_ARTIGO],
    ['GET', '/api/admin/items/{id}', [AdminItemController::class, 'mostrar'], SEM_ARTIGO],
    ['GET', '/api/admin/items/{id}/matches', [AdminItemController::class, 'procurasParecidas'], SEM_ARTIGO],

    // Fotografias
    ['POST', '/api/items/{id}/photos', [FotoController::class, 'adicionar'], SEM_ARTIGO],
    ['GET', '/api/items/{id}/photos', [FotoController::class, 'listar'], SEM_ARTIGO],
    ['GET', '/api/photos/{id}', [FotoController::class, 'mostrar'], SEM_FOTO],
    ['DELETE', '/api/photos/{id}', [FotoController::class, 'apagar'], SEM_FOTO],

    // Devoluções (equipa)
    ['POST', '/api/admin/items/{id}/return', [DevolucaoController::class, 'criar'], SEM_ARTIGO],
    ['GET', '/api/admin/returns', [DevolucaoController::class, 'listarTodos']],
    ['GET', '/api/admin/users', [AdminUtilizadorController::class, 'pesquisar']],
    ['POST', '/api/admin/collection-requests/{codigo}/confirm', [DevolucaoController::class, 'confirmarPorCodigo']],

    // Notificações
    ['GET', '/api/notifications', [NotificacaoController::class, 'listar']],
    ['PATCH', '/api/notifications/{id}/read', [NotificacaoController::class, 'marcarLida'], SEM_NOTIFICACAO],

    // Levantamentos (a rota das notificações é antiga: só responde que o código vem da reclamação)
    ['POST', '/api/notifications/{id}/collection-request', [PedidoLevantamentoController::class, 'criar'], SEM_NOTIFICACAO],
    ['GET', '/api/admin/collection-requests/{codigo}', [PedidoLevantamentoController::class, 'consultar']],
    ['POST', '/api/claims/{id}/collection-request', [PedidoLevantamentoController::class, 'criarPorReclamacao'], SEM_RECLAMACAO],

    // Reclamações
    ['POST', '/api/items/{id}/claims', [ReclamacaoController::class, 'criar'], SEM_ARTIGO],
    ['GET', '/api/admin/claims', [ReclamacaoController::class, 'listarTodos']],
    ['PATCH', '/api/admin/claims/{id}', [ReclamacaoController::class, 'decidir'], SEM_RECLAMACAO],
    ['GET', '/api/claims/mine', [ReclamacaoController::class, 'listarMinhas']],
    ['POST', '/api/admin/claims/{id}/reopen', [ReclamacaoController::class, 'reabrir'], SEM_RECLAMACAO],
];

encaminhar($rotas, $metodo, $caminho);
