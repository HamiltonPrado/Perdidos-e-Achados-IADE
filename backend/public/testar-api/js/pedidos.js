// Pedidos à API (com CSRF e histórico), sessão da equipa/aluno e dados de referência.

import {
  $,
  assert,
  setVar,
  state,
  syncSettings,
  targetUrl,
  updateCounts,
  updateSession,
  vars,
} from './comum.js';
import { renderHistory, renderRoutes } from './explorador.js';
import { endpoints } from './rotas.js';

async function request(method, path, body, options = {}) {
  if (state.stopping) throw new DOMException('Execução interrompida.', 'AbortError');
  const url = targetUrl(path),
    headers = { Accept: options.image ? 'image/png,image/jpeg,application/json' : 'application/json' };
  if (body !== undefined && !(body instanceof FormData)) headers['Content-Type'] = 'application/json';
  if (options.csrf !== false && method !== 'GET' && state.csrf) headers['X-CSRF-Token'] = state.csrf;
  const abort = new AbortController();
  state.abort = abort;
  const timer = setTimeout(() => abort.abort(), 15000);
  const t = performance.now();
  const rec = {
    id: state.requests.length + 1,
    time: new Date().toLocaleTimeString('pt-PT'),
    method,
    path,
    displayPath: path.replace(/(\/collection-requests\/)[^/?]+/, '$1[ocultado]'),
    role: state.user?.role || 'sem sessão',
    suite: state.activeSuite,
    status: 0,
    ms: 0,
    data: null,
  };
  try {
    const res = await fetch(url, {
      method,
      headers,
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body),
      signal: abort.signal,
    });
    rec.status = res.status;
    rec.contentType = res.headers.get('Content-Type') || '';
    if (rec.contentType.startsWith('image/')) {
      rec.image = await res.blob();
      rec.bytes = rec.image.size;
      rec.data = { imagem: true, tipo: rec.contentType, bytes: rec.bytes };
    } else {
      const text = await res.text();
      try {
        rec.data = JSON.parse(text);
      } catch {
        rec.data = text.slice(0, 16000);
      }
    }
    if (method === 'POST' && path === '/api/login' && res.ok) {
      if (typeof rec.data?.csrf_token !== 'string' || !rec.data?.utilizador)
        throw new Error('Login sem utilizador ou csrf_token.');
      state.csrf = rec.data.csrf_token;
      state.user = rec.data.utilizador;
      updateSession();
      if (state.user.role === 'user') setVar('user_id', state.user.id);
    }
    if (method === 'POST' && path === '/api/logout' && res.ok) {
      state.csrf = '';
      state.user = null;
      updateSession();
    }
    if (res.status === 401) {
      state.csrf = '';
      state.user = null;
      updateSession();
    }
    rec.summary =
      rec.data?.erro || rec.data?.mensagem || (rec.image ? 'Imagem recebida' : 'Resposta recebida');
    if (res.ok) {
      const d = rec.data;
      if (d?.item?.id) {
        setVar('item_id', d.item.id);
        if (d.item.tipo === 'lost') setVar('lost_id', d.item.id);
        if (d.item.tipo === 'found') {
          setVar('found_id', d.item.id);
          if (d.item.estado_recepcao === 'por_entregar') setVar('pending_found_id', d.item.id);
        }
      }
      if (d?.foto?.id) setVar('photo_id', d.foto.id);
      if (d?.reclamacao?.id) setVar('claim_id', d.reclamacao.id);
      if (d?.pedido?.codigo) setVar('code', d.pedido.codigo);
    }
    return rec;
  } catch (error) {
    rec.data = {
      erro: state.stopping
        ? 'Execução interrompida.'
        : error.name === 'AbortError'
          ? 'Tempo de resposta excedido (15 s). O pedido pode ter sido processado pelo servidor.'
          : error.message === 'Failed to fetch' || error.message === 'Load failed'
            ? 'Erro de rede. Verifica o MAMP, o endereço e a origem do painel.'
            : error.message,
    };
    rec.summary = rec.data.erro;
    throw Object.assign(error, { record: rec });
  } finally {
    clearTimeout(timer);
    state.abort = null;
    rec.ms = Math.round(performance.now() - t);
    state.requests.push(rec);
    const endpoint = endpoints.find(
      (e) =>
        e.method === method &&
        new RegExp(
          '^' +
            e.path
              .split('?')[0]
              .split(/\{\{[a-z_]+\}\}/)
              .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
              .join('[^/]+') +
            '$',
        ).test(path.split('?')[0]),
    );
    if (endpoint) state.covered.add(endpoint.id);
    updateCounts();
    renderHistory();
    renderRoutes();
  }
}

function statusCheck(r, expected) {
  const allowed = Array.isArray(expected) ? expected : [expected];
  assert(
    allowed.includes(r.status),
    `Esperado HTTP ${allowed.join('/')} · recebido ${r.status}. ${r.data?.erro || ''}`,
  );
}

async function login(role) {
  const key = role === 'admin' ? 'admin' : 'student',
    email = $(key + 'Email').value.trim(),
    password = $(key + 'Password').value;
  if (!email || !password)
    throw new Error(
      'Preenche o email e a palavra-passe ' +
        (role === 'admin' ? 'da equipa' : 'do aluno') +
        ' na Visão geral.',
    );
  state.user = null;
  state.csrf = '';
  updateSession();
  const r = await request('POST', '/api/login', { email, password }, { csrf: false });
  statusCheck(r, 200);
  assert(
    r.data.utilizador.role === (role === 'admin' ? 'admin' : 'user'),
    'A conta indicada não tem o perfil esperado.',
  );
  return r;
}

async function ensure(role) {
  const expected = role === 'admin' ? 'admin' : 'user';
  if (state.user?.role !== expected || !state.csrf) await login(role);
}

async function refData() {
  syncSettings();
  const c = await request('GET', '/api/categories');
  statusCheck(c, 200);
  assert(Array.isArray(c.data.categorias), 'A listagem de categorias não contém categorias[].');
  const chosen =
    c.data.categorias.find((x) => Number(x.id) === Number(vars.category_id)) || c.data.categorias[0];
  assert(chosen, 'Não existem categorias na base de dados.');
  setVar('category_id', Number(chosen.id));
  $('categoryId').value = chosen.id;
  const p = await request('GET', '/api/collection-points');
  statusCheck(p, 200);
  assert(Array.isArray(p.data.pontos_recolha), 'Resposta sem pontos_recolha[].');
  const point =
    p.data.pontos_recolha.find((x) => Number(x.id) === Number(vars.point_id)) || p.data.pontos_recolha[0];
  assert(point, 'Não existem pontos de recolha.');
  setVar('point_id', Number(point.id));
  $('pointId').value = point.id;
  assert(
    Number.isInteger(Number(vars.location_id)) && Number(vars.location_id) > 0,
    'Indica um local válido na Visão geral.',
  );
  return { c, p };
}

async function api(method, path, body, expected = 200, options) {
  const r = await request(method, path, body, options);
  statusCheck(r, expected);
  return r;
}

export { api, ensure, login, refData, request };
