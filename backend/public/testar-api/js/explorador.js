// Explorador da API: lista de rotas, editor do pedido, resposta e histórico.

import { $, escapeHtml, safe, state, syncSettings } from './comum.js';
import { endpoints } from './rotas.js';

function renderHistory() {
  const box = $('history');
  if (!state.requests.length) {
    box.className = 'empty';
    box.textContent = 'Ainda não há pedidos.';
    return;
  }
  box.className = 'logs';
  box.innerHTML = state.requests
    .slice()
    .reverse()
    .map(
      (r) =>
        `<div class="logitem" data-request="${r.id}"><div class="topline"><span><b>${escapeHtml(r.method)}</b> ${escapeHtml(r.displayPath)}</span><span class="${r.status >= 400 ? 'error-text' : ''}">${r.status || 'REDE'} · ${r.ms} ms</span></div><div class="bottomline">${escapeHtml(r.time)} · ${escapeHtml(r.role)} · ${escapeHtml(r.summary)}</div></div>`,
    )
    .join('');
}

function renderRoutes() {
  const q = $('routeSearch').value.toLowerCase(),
    method = $('methodFilter').value,
    group = $('groupFilter').value;
  let last = '';
  $('endpointList').innerHTML =
    endpoints
      .filter(
        (e) =>
          (!q || (e.path + ' ' + e.name + ' ' + e.group).toLowerCase().includes(q)) &&
          (!method || e.method === method) &&
          (!group || e.group === group),
      )
      .map((e) => {
        const heading = last !== e.group ? `<div class="route-group">${escapeHtml(e.group)}</div>` : '';
        last = e.group;
        return (
          heading +
          `<div class="endpoint ${state.selected?.id === e.id ? 'selected' : ''}" role="button" tabindex="0" data-endpoint="${e.id}"><div class="desc">${escapeHtml(e.name)}</div><span class="method ${e.method}">${e.method}</span> <code>${escapeHtml(e.path)}</code><div class="meta">${e.role === 'admin' ? 'Equipa' : e.role === 'public' ? 'Público' : 'Aluno autenticado'} · ${state.covered.has(e.id) ? 'pedido executado nesta sessão' : 'ainda não executado'}</div></div>`
        );
      })
      .join('') || '<div class="empty">Nenhum endpoint corresponde à pesquisa.</div>';
}

function selectEndpoint(id) {
  const e = endpoints.find((x) => x.id === id);
  state.selected = e;
  $('editorTitle').textContent = e.name;
  $('editorRole').textContent = e.role === 'admin' ? 'Equipa' : e.role === 'public' ? 'Público' : 'Aluno';
  $('editorMethod').textContent = e.method;
  $('editorMethod').className = 'method ' + e.method;
  $('editorPath').value = e.path;
  syncSettings();
  $('editorBody').value = typeof e.body === 'function' ? JSON.stringify(e.body(), null, 2) : '';
  $('editorBody').disabled = e.body === 'file' || e.method === 'GET';
  $('fileWrap').classList.toggle('hidden', e.body !== 'file');
  $('editorNote').textContent =
    e.note || 'Pedido à API real. Nas escritas, confirma o alvo e a sessão antes de enviar.';
  $('manualRole').value = e.role === 'public' ? 'current' : e.role;
  $('sendCsrf').checked = true;
  renderRoutes();
}

function showResponse(r) {
  $('responseMeta').textContent = `${r.method} ${r.displayPath} · HTTP ${r.status || '—'} · ${r.ms} ms`;
  $('responseBox').textContent = r.image
    ? `Imagem recebida · ${r.contentType} · ${r.bytes} bytes`
    : typeof r.data === 'string'
      ? r.data
      : JSON.stringify(safe(r.data), null, 2);
  $('responseImage').classList.toggle('hidden', !r.image);
  if (state.imageUrl) {
    URL.revokeObjectURL(state.imageUrl);
    state.imageUrl = null;
  }
  if (r.image) {
    state.imageUrl = URL.createObjectURL(r.image);
    $('responseImage').src = state.imageUrl;
  }
}

export { renderHistory, renderRoutes, selectEndpoint, showResponse };
