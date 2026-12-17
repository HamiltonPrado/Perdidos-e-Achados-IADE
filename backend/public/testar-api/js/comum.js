// Utilitários e estado partilhado por todo o painel.

import { endpoints } from './rotas.js';

const $ = (id) => document.getElementById(id);

const escapeHtml = (x) =>
  String(x ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );

const state = {
  csrf: '',
  user: null,
  busy: false,
  stopping: false,
  requests: [],
  checks: [],
  covered: new Set(),
  selected: null,
  abort: null,
  activeSuite: '',
  imageUrl: null,
};

const vars = {
  category_id: 3,
  location_id: 2,
  point_id: 1,
  page: 1,
  item_id: '',
  lost_id: '',
  found_id: '',
  pending_found_id: '',
  claim_id: '',
  photo_id: '',
  notification_id: '',
  code: '',
  user_id: '',
};

function today() {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Lisbon',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function toast(msg) {
  $('toast').textContent = msg;
  $('toast').classList.remove('hidden');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => $('toast').classList.add('hidden'), 5500);
}

function showView(name) {
  document.querySelectorAll('.view').forEach((el) => el.classList.toggle('active', el.id === 'view-' + name));
  document
    .querySelectorAll('.nav button')
    .forEach((el) => el.classList.toggle('active', el.dataset.view === name));
  window.scrollTo?.({ top: 0, behavior: 'smooth' });
}

function syncSettings() {
  for (const [input, key] of [
    ['categoryId', 'category_id'],
    ['locationId', 'location_id'],
    ['pointId', 'point_id'],
  ])
    vars[key] = Number($(input).value);
}

function setVar(key, value) {
  if (value === undefined || value === null) return;
  vars[key] = value;
  const input = $('var-' + key);
  if (input) input.value = value;
}

function safe(value) {
  const secret =
    /^(password|password_hash|csrf_token|codigo|resposta|resposta_esperada|resposta_secreta|informacao_adicional|observacoes_internas|token_reserva|email|aluno_email)$/i;
  if (Array.isArray(value)) return value.map(safe);
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, secret.test(k) ? '[ocultado]' : safe(v)]),
    );
  return value;
}

function checkNoSecrets(data) {
  const denied = new Set(['resposta_esperada', 'observacoes_internas', 'localizacao_stock', 'password_hash']);
  function walk(x) {
    if (x && typeof x === 'object')
      for (const [k, v] of Object.entries(x)) {
        if (denied.has(k)) throw new Error('Campo privado exposto: ' + k);
        walk(v);
      }
  }
  walk(data);
}

function targetUrl(path) {
  if (location.protocol === 'file:')
    throw new Error(
      'Abre o painel pelo servidor (https://localhost:8443/api/testar-api/), não por duplo clique.',
    );
  const raw = $('baseUrl')
    .value.trim()
    .replace(/\/+$/, '')
    .replace(/\/api$/, '');
  const base = new URL(raw);
  if (
    !['http:', 'https:'].includes(base.protocol) ||
    base.username ||
    base.password ||
    base.search ||
    base.hash
  )
    throw new Error('Usa um endereço HTTP válido, sem credenciais, parâmetros ou fragmentos.');
  if (base.origin !== location.origin)
    throw new Error(
      'Origem diferente: abre este painel em ' +
        base.origin +
        '/api/testar-api/. Sessões e CSRF requerem a mesma origem.',
    );
  if (!path.startsWith('/api/')) throw new Error('O caminho deve começar por /api/.');
  return raw + path;
}

function resolvePath(path) {
  return path.replace(/\{\{([a-z_]+)\}\}/g, (_, key) => {
    const v = vars[key];
    if (v === undefined || v === null || v === '')
      throw new Error('Preenche a variável ' + key + ' no explorador de endpoints.');
    return encodeURIComponent(v);
  });
}

function updateSession() {
  const p = $('sessionPill');
  p.textContent = state.user
    ? `${state.user.nome || state.user.email || 'Conta'} · ${state.user.role === 'admin' ? 'equipa' : 'aluno'}`
    : 'Sem sessão verificada';
  p.className = 'pill' + (state.user ? ' green' : '');
}

function updateCounts() {
  $('endpointCount').textContent = endpoints.length;
  $('passedCount').textContent = state.checks.filter((x) => x.status === 'pass').length;
  $('failedCount').textContent = state.checks.filter((x) => x.status === 'fail').length;
  $('coverageCount').textContent = state.covered.size + ' / ' + endpoints.length;
  const n = state.checks.length;
  $('checkSummary').textContent = n
    ? `${n} verificações · ${state.checks.filter((x) => x.status === 'skip').length} por testar`
    : 'Ainda não executadas';
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function positiveId(v, name) {
  assert(Number.isSafeInteger(Number(v)) && Number(v) > 0, 'A API não devolveu um ID válido: ' + name);
  return Number(v);
}

function lostReference(id) {
  return 'PER-' + String(id).padStart(6, '0');
}

function foundReference(id) {
  return 'ACH-' + String(id).padStart(6, '0');
}

export {
  $,
  assert,
  checkNoSecrets,
  escapeHtml,
  foundReference,
  lostReference,
  positiveId,
  resolvePath,
  safe,
  setVar,
  showView,
  state,
  syncSettings,
  targetUrl,
  toast,
  today,
  updateCounts,
  updateSession,
  vars,
};
