import { api, BASE_URL } from './api.js';
import { Item } from '../models/Item.js';
import { prepararFoto } from '../utilities/tools.js';
import { PRATELEIRAS, OCUPA_PRATELEIRA } from '../utilities/stock.js';

const normalizar = (texto = '') =>
  texto.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();

export function respostaCoincide(resposta, esperada) {
  return !!esperada && normalizar(resposta) === normalizar(esperada);
}

const urlFoto = (id) => `${BASE_URL}/photos/${id}`;

// O inventário (/api/admin/items) traz os nomes (categoria, local, quem registou) e a 1.ª foto;
// várias funções precisam dele, por isso guarda-se o pedido durante a visita à página.
let inventario = null;
function carregarInventario() {
  inventario ??= api.get('/admin/items').then(({ artigos }) => artigos.filter((a) => a.tipo === 'found'));
  return inventario;
}
// Depois de uma alteração, o próximo pedido volta a ir ao servidor.
function esquecerInventario() {
  inventario = null;
}

function itemDoInventario(a) {
  return Item.doBackend(a, a.foto_id ? [urlFoto(a.foto_id)] : []);
}

// Reclamação da API → "pedido" usado nas páginas da receção.
// O artigo do inventário dá a referência, a foto e o local.
// Depois da entrega, a reclamação aprovada continua "aprovada" mas o objeto passa a "devolvido".
// Pedidos ainda por decidir de um objeto que já não está ativo (entregue a outra pessoa ou
// arquivado) ficam "fechados": já não há nada a validar.
function estadoPedido(r) {
  if (r.estado === 'aprovada' && r.estado_artigo === 'devolvido') return 'concluida';
  // Entrega ao balcão («Registar entrega») ao próprio aluno do pedido: também foi levantado.
  if (r.estado_artigo === 'devolvido' && r.devolvido_a != null && Number(r.devolvido_a) === Number(r.user_id)) {
    return 'concluida';
  }
  if (['pendente', 'reaberta'].includes(r.estado) && r.estado_artigo !== 'ativo') return 'fechada';
  return r.estado;
}

function pedidoDoBackend(r) {
  return {
    id: r.id,
    itemId: r.item_achado_id,
    objeto: r.achado_titulo,
    referencia: r.achado_referencia ?? null,
    foto: r.achado_foto_id ? urlFoto(r.achado_foto_id) : null,
    local: r.achado_local ?? null,
    aluno: { id: r.user_id, nome: r.aluno_nome, email: r.aluno_email },
    pergunta: r.pergunta_secreta,
    resposta: r.resposta,
    respostaEsperada: r.resposta_esperada,
    informacao: r.informacao_adicional ?? '',
    fotos: [], // o backend não guarda fotos de prova
    estado: estadoPedido(r),
    motivo: r.motivo_decisao ?? '',
    codigo: null, // o código é pedido pelo aluno depois da aprovação; a equipa não o vê aqui
    pontoRecolha: r.ponto_recolha,
    estadoArtigo: r.estado_artigo,
    criadoEm: r.criado_em,
  };
}

export const adminService = {
  // GET /api/admin/items  →  { artigos }  (só os achados)
  async listarObjetos() {
    const artigos = await carregarInventario();
    return artigos.map(itemDoInventario);
  },

  // GET /api/admin/items/:id — tudo num só pedido: dados de gestão, nomes e ids das fotos.
  // Devolve null se o objeto não existir.
  async getObjeto(id) {
    try {
      const { artigo } = await api.get(`/admin/items/${encodeURIComponent(id)}`);
      if (artigo.tipo !== 'found') return null; // ex.: PER-000048 é um perdido, não um achado
      return Item.doBackend(artigo, (artigo.foto_ids ?? []).map(urlFoto));
    } catch (erro) {
      if (erro.status === 404) return null;
      throw erro;
    }
  },

  // A referência que o aluno indica na receção (ENT-000050) tem o mesmo número que o registo;
  // também aceita ACH-000050 ou só 50.
  async procurarPorReferencia(referencia) {
    const numero = Number(referencia.replace(/\D/g, ''));
    if (!numero) return null;
    return this.getObjeto(numero);
  },

  // Prateleiras sem nenhum objeto guardado. Um objeto devolvido deixa de ocupar a sua.
  async prateleirasLivres() {
    const objetos = await this.listarObjetos();
    const ocupadas = new Set(
      objetos.filter((o) => OCUPA_PRATELEIRA.includes(o.estado)).map((o) => o.localizacaoStock)
    );
    return PRATELEIRAS.filter((p) => !ocupadas.has(p));
  },

  // GET /api/collection-points  →  { pontos_recolha }
  async listarPontosRecolha() {
    const { pontos_recolha: pontos } = await api.get('/collection-points');
    return pontos;
  },

  // POST /api/admin/items/:id/receive — confirma a entrada e define a pergunta secreta.
  async confirmarEntrada(id, { pontoRecolhaId, localizacaoStock, observacoes, pergunta, respostaEsperada }) {
    const { item } = await api.post(`/admin/items/${encodeURIComponent(id)}/receive`, {
      ponto_recolha_id: Number(pontoRecolhaId),
      localizacao_stock: localizacaoStock,
      observacoes_internas: observacoes || null,
      pergunta_secreta: pergunta,
      resposta_esperada: respostaEsperada,
    });
    esquecerInventario();
    return this.getObjeto(item.id);
  },

  // PUT /api/admin/items/:id — a equipa corrige os dados de um objeto já na receção.
  // O backend volta a pôr o objeto na fila da IA se o texto mudar e, se a pergunta secreta
  // mudar, revoga as aprovações e os códigos que dependiam dela (devolve quantos).
  async atualizarObjeto(id, dados) {
    const resposta = await api.put(`/admin/items/${encodeURIComponent(id)}`, {
      titulo: dados.titulo,
      descricao: dados.descricao,
      category_id: Number(dados.categoriaId),
      location_id: Number(dados.localId),
      data_ocorrencia: dados.dataEncontrado,
      ponto_recolha_id: Number(dados.pontoRecolhaId),
      pergunta_secreta: dados.pergunta,
      resposta_esperada: dados.respostaEsperada,
      localizacao_stock: dados.localizacaoStock || null,
      observacoes_internas: dados.observacoes || null,
      entregue_por: dados.entreguePor || null,
    });
    esquecerInventario();
    return resposta;
  },

  // GET /api/admin/items/:id/matches — procuras de alunos que a IA achou parecidas com este
  // achado (da mais parecida para a menos), com o nome e o email de quem procura.
  async procurasParecidas(id) {
    const { ia_estado: estadoIa, procuras } = await api.get(`/admin/items/${encodeURIComponent(id)}/matches`);
    return {
      estadoIa,
      procuras: procuras.map((p) => ({
        id: p.id,
        referencia: p.referencia,
        titulo: p.titulo,
        descricao: p.descricao,
        local: p.local,
        dataPerdido: p.data_ocorrencia,
        semelhanca: Number(p.score),
        matchId: p.match_id,
        aluno: { id: p.aluno_id, nome: p.aluno_nome, email: p.aluno_email },
      })),
    };
  },

  // GET /api/admin/users?q= — alunos com o texto no nome ou no email (até 8).
  async pesquisarAlunos(texto) {
    const { alunos } = await api.get(`/admin/users?q=${encodeURIComponent(texto)}`);
    return alunos;
  },

  // POST /api/admin/items/:id/return — entrega ao balcão sem código de levantamento.
  // Se o aluno tinha uma procura parecida (sugestão da IA), liga-a: fica resolvida também.
  async registarEntrega(id, { alunoId, perdidoId = null, matchId = null }) {
    const corpo = { recebido_por: Number(alunoId) };
    if (perdidoId) corpo.item_perdido_id = Number(perdidoId);
    if (matchId) corpo.match_id = Number(matchId);
    const { devolucao } = await api.post(`/admin/items/${encodeURIComponent(id)}/return`, corpo);
    esquecerInventario();
    return devolucao;
  },

  // PATCH /api/admin/items/:id/archive — tira o objeto da lista pública (ex.: entregue aos
  // perdidos e achados central, ou registado por engano). Liberta a prateleira.
  async arquivarObjeto(id) {
    await api.patch(`/admin/items/${encodeURIComponent(id)}/archive`);
    esquecerInventario();
  },

  // POST /api/admin/items/found (JSON) + POST /api/items/:id/photos por cada foto.
  // O objeto fica logo "na receção" (a equipa recebe-o em mão).
  async publicarObjeto(dados) {
    const fotos = [];
    for (const [n, ficheiro] of dados.fotos.entries()) {
      fotos.push(await prepararFoto(ficheiro, n + 1));
    }

    const { item } = await api.post('/admin/items/found', {
      titulo: dados.titulo,
      descricao: dados.descricao,
      category_id: Number(dados.categoriaId),
      location_id: Number(dados.localId),
      data_ocorrencia: dados.dataEncontrado,
      ponto_recolha_id: Number(dados.pontoRecolhaId),
      pergunta_secreta: dados.pergunta,
      resposta_esperada: dados.respostaEsperada,
      localizacao_stock: dados.localizacaoStock || null,
      // O backend não tem campo para "entregue por": fica nas observações internas.
      entregue_por: dados.entreguePor || null,
    });

    for (const [n, foto] of fotos.entries()) {
      const formData = new FormData();
      formData.append('foto', foto, `foto-${n + 1}.jpg`);
      try {
        await api.post(`/items/${item.id}/photos`, formData);
      } catch (erro) {
        throw new Error(`O objeto foi publicado (${item.referencia}), mas a foto ${n + 1} não foi enviada: ${erro.message}`);
      }
    }
    esquecerInventario();
    return new Item({ id: item.id, referencia: item.referencia, titulo: dados.titulo });
  },

  // GET /api/admin/claims  →  { reclamacoes }
  async listarPedidos() {
    const { reclamacoes } = await api.get('/admin/claims');
    return reclamacoes.map(pedidoDoBackend);
  },

  async getPedido(id) {
    const pedidos = await this.listarPedidos();
    return pedidos.find((p) => p.id === Number(id)) ?? null;
  },

  // PATCH /api/admin/claims/:id   { estado: 'aprovada' | 'recusada', motivo_decisao }
  async decidirPedido(id, estado, motivo = '') {
    await api.patch(`/admin/claims/${encodeURIComponent(id)}`, { estado, motivo_decisao: motivo || null });
    esquecerInventario();
    return this.getPedido(id);
  },

  // POST /api/admin/claims/:id/reopen — dá ao aluno outra oportunidade depois de uma recusa.
  // O aluno é avisado nas notificações e pode responder outra vez.
  async reabrirPedido(id) {
    await api.post(`/admin/claims/${encodeURIComponent(id)}/reopen`);
    esquecerInventario();
    return this.getPedido(id);
  },

  // GET /api/admin/collection-requests/:codigo
  async consultarCodigo(codigo) {
    const limpo = codigo.replace(/[\s-]/g, '').toUpperCase();
    const { pedido } = await api.get(`/admin/collection-requests/${encodeURIComponent(limpo)}`);
    const achado = await this.getObjeto(pedido.achado.id).catch(() => null);
    return {
      codigo: pedido.codigo,
      aluno: pedido.aluno,
      objeto: pedido.achado.titulo,
      referencia: achado?.referencia,
      pontoRecolha: pedido.ponto_recolha.nome,
      prateleira: achado?.localizacaoStock,
    };
  },

  // POST /api/admin/collection-requests/:codigo/confirm
  async confirmarLevantamento(codigo) {
    const limpo = codigo.replace(/[\s-]/g, '').toUpperCase();
    const { devolucao } = await api.post(`/admin/collection-requests/${encodeURIComponent(limpo)}/confirm`);
    esquecerInventario();
    return devolucao.id;
  },

  // GET /api/admin/returns  →  { devolucoes }
  async listarDevolucoes() {
    const { devolucoes } = await api.get('/admin/returns');
    return devolucoes.map((d) => {
      return {
        id: d.id,
        itemId: d.item_achado_id,
        item: new Item({
          id: d.item_achado_id,
          titulo: d.achado_titulo,
          referencia: d.achado_referencia,
          estado: 'devolvido',
          fotos: d.achado_foto_id ? [urlFoto(d.achado_foto_id)] : [],
        }),
        entregueA: { id: d.recebido_por, nome: d.recebido_por_nome },
        confirmadoPor: d.confirmado_por_nome,
        pontoRecolha: d.ponto_recolha,
        devolvidoEm: d.devolvido_em,
      };
    });
  },
};
