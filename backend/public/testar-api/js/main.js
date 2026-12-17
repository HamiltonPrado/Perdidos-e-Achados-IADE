// Arranque do painel: liga os botões e formulários e mostra o ecrã inicial.

import {
  $,
  assert,
  checkNoSecrets,
  escapeHtml,
  resolvePath,
  safe,
  setVar,
  showView,
  state,
  syncSettings,
  targetUrl,
  toast,
  updateCounts,
  vars,
} from './comum.js';
import {
  cicloMapa,
  comandosDocker,
  definirAoVivo,
  docker,
  executarAcao,
  iniciarContinuidade,
  lerCluster,
  pararContinuidade,
  urlControlo,
} from './docker.js';
import { renderHistory, renderRoutes, selectEndpoint, showResponse } from './explorador.js';
import { api, ensure, login, request } from './pedidos.js';
import { endpoints } from './rotas.js';
import { exportReport, runSuites, single, suites } from './testes/execucao.js';
import { png, suiteFns } from './testes/suites.js';

function init() {
  $('baseUrl').value = location.protocol === 'file:' ? 'http://127.0.0.1' : location.origin;
  if (location.protocol === 'file:') {
    $('environmentWarning').textContent =
      'Abre o painel pelo servidor (https://localhost:8443/api/testar-api/): por duplo clique os pedidos ficam bloqueados.';
    $('environmentWarning').classList.remove('hidden');
  }
  $('suiteCards').innerHTML = suites
    .map(
      (s) =>
        `<article class="card suite ${s.id === 'lifecycle' ? 'suite-main' : ''}"><span class="number">${s.n} / CENÁRIO</span><h3>${s.name}</h3><p>${s.text}</p><span class="tag">${s.tag}</span><button data-suite="${s.id}">Executar cenário →</button></article>`,
    )
    .join('');
  $('groupFilter').innerHTML += [...new Set(endpoints.map((e) => e.group))]
    .map((g) => `<option>${g}</option>`)
    .join('');
  $('variableFields').innerHTML = Object.entries(vars)
    .map(
      ([k, v]) =>
        `<div><label for="var-${k}">${k}</label><input id="var-${k}" data-variable="${k}" value="${escapeHtml(v)}" autocomplete="off"></div>`,
    )
    .join('');
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-view],[data-goto],[data-suite],[data-endpoint],[data-request]');
    if (!b) return;
    if (b.dataset.view) showView(b.dataset.view);
    if (b.dataset.goto) showView(b.dataset.goto);
    if (b.dataset.suite) runSuites([b.dataset.suite]);
    if (b.dataset.endpoint) selectEndpoint(b.dataset.endpoint);
    if (b.dataset.request) {
      showView('endpoints');
      const r = state.requests.find((x) => x.id === Number(b.dataset.request));
      showResponse(r);
    }
  });
  $('endpointList').addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.dataset.endpoint) {
      e.preventDefault();
      selectEndpoint(e.target.dataset.endpoint);
    }
  });
  $('variableFields').addEventListener('input', (e) => {
    if (e.target.dataset.variable) vars[e.target.dataset.variable] = e.target.value;
  });
  for (const id of ['routeSearch', 'methodFilter', 'groupFilter'])
    $(id).addEventListener('input', renderRoutes);
  for (const id of ['categoryId', 'locationId', 'pointId'])
    $(id).addEventListener('change', () => {
      syncSettings();
      for (const key of ['category_id', 'location_id', 'point_id']) setVar(key, vars[key]);
    });
  $('demoAccounts').onclick = () => {
    $('studentEmail').value = '20202600@iade.pt';
    $('studentPassword').value = 'aluno123';
    $('adminEmail').value = 'admin@iade.pt';
    $('adminPassword').value = 'admin123';
    toast('Contas fictícias de exemplo preenchidas. Ajusta se as alteraste.');
  };
  $('loginStudent').onclick = () =>
    single(async () => {
      const r = await login('student');
      showResponse(r);
      toast('Sessão do aluno iniciada.');
    });
  $('loginAdmin').onclick = () =>
    single(async () => {
      const r = await login('admin');
      showResponse(r);
      toast('Sessão da equipa iniciada.');
    });
  $('logoutBtn').onclick = () =>
    single(async () => {
      if (!state.csrf) throw new Error('Entra primeiro pelo painel para obter o CSRF e terminar a sessão.');
      const r = await api('POST', '/api/logout');
      showResponse(r);
    });
  $('connectBtn').onclick = () =>
    single(async () => {
      let ok = false;
      try {
        const h = await api('GET', '/api/health');
        assert(h.data?.estado === 'ok', 'Resposta de saúde inesperada.');
        await api('GET', '/api/health/database');
        ok = true;
        toast('PHP e ligação à base de dados confirmados.');
      } finally {
        $('healthPill').textContent = ok ? 'Ligação confirmada' : 'Falha na ligação';
        $('healthPill').className = 'pill ' + (ok ? 'green' : 'red');
        $('sideConnection').textContent = ok ? 'API disponível' : 'API por verificar';
        $('connectionDot').classList.toggle('on', ok);
      }
    });
  $('runAll').onclick = () => runSuites(['read', 'lifecycle', 'refusal', 'photos', 'management']);
  $('stopBtn').onclick = () => {
    state.stopping = true;
    state.abort?.abort();
    $('runDetail').textContent = 'A interromper… Os pedidos já processados não são revertidos.';
  };
  $('sendBtn').onclick = () =>
    single(async () => {
      if (!state.selected) throw new Error('Seleciona um endpoint.');
      const role = $('manualRole').value;
      if (role !== 'current') await ensure(role);
      const method = state.selected.method,
        path = resolvePath($('editorPath').value.trim());
      let body;
      if (state.selected.body === 'file') {
        body = new FormData();
        body.append(
          'foto',
          $('uploadFile').files[0] || png(),
          $('uploadFile').files[0]?.name || 'teste-lab.png',
        );
      } else if ($('editorBody').value.trim() && method !== 'GET') {
        try {
          body = JSON.parse($('editorBody').value);
        } catch {
          throw new Error('O JSON do pedido é inválido. Corrige-o antes de enviar.');
        }
      }
      const r = await request(method, path, body, {
        csrf: $('sendCsrf').checked,
        image: state.selected.id === 'photo',
      });
      showResponse(r);
    });
  $('exportBtn').onclick = exportReport;
  $('exportHistory').onclick = exportReport;
  $('clearHistory').onclick = () => {
    state.requests = [];
    state.checks = [];
    state.covered.clear();
    $('checks').className = 'empty';
    $('checks').textContent = 'Os resultados aparecem aqui, à medida que a API responde.';
    renderHistory();
    updateCounts();
    renderRoutes();
    toast('Histórico do painel limpo. A base de dados não foi alterada.');
  };
  $('dockerCmds').innerHTML = comandosDocker
    .map(
      ([txt, cmd], i) =>
        `<div class="cmd"><div><small>${escapeHtml(txt)}</small><code>${escapeHtml(cmd)}</code></div><button class="quiet" data-copiar="${i}">Copiar</button></div>`,
    )
    .join('');
  $('dockerCmds').addEventListener('click', (e) => {
    const b = e.target.closest('[data-copiar]');
    if (!b) return;
    navigator.clipboard.writeText(comandosDocker[Number(b.dataset.copiar)][1]).then(
      () => toast('Comando copiado. Cola-o no terminal, na pasta do projeto.'),
      () => toast('Não foi possível copiar: seleciona o comando à mão.'),
    );
  });
  $('clusterRefresh').onclick = () => lerCluster();
  $('clusterAuto').onchange = (e) => definirAoVivo(e.target.checked);
  $('mapaAoVivo').onchange = (e) => definirAoVivo(e.target.checked);
  $('mapaAcoes').addEventListener('click', (e) => {
    const b = e.target.closest('[data-acao]');
    if (!b || b.disabled) return;
    b.disabled = true;
    executarAcao(b.dataset.servico, b.dataset.acao);
  });
  document.querySelector('.nav [data-view="docker"]').addEventListener('click', () => {
    if (!docker.auto) definirAoVivo(true);
  });
  // Login da equipa no topo da página de falhas: usa os mesmos campos da Ligação e contas.
  $('dkLogin').onclick = () =>
    single(async () => {
      $('adminEmail').value = $('dkEmail').value;
      $('adminPassword').value = $('dkPassword').value;
      await login('admin');
      toast('Sessão da equipa iniciada.');
      cicloMapa();
    });
  $('dkPassword').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') $('dkLogin').click();
  });
  // Ferramentas da API escondidas por omissão; o botão mostra-as (e lembra a escolha neste browser).
  const mostrarApi = (aberto) => {
    $('navApi').hidden = !aberto;
    $('navApiBotao').setAttribute('aria-expanded', String(aberto));
    try {
      localStorage.setItem('painel-api', aberto ? '1' : '0');
    } catch {}
  };
  $('navApiBotao').onclick = () => mostrarApi($('navApi').hidden);
  let apiAberta = false;
  try {
    apiAberta = localStorage.getItem('painel-api') === '1';
  } catch {}
  mostrarApi(apiAberta);
  // Logs dos contentores (GET /controlo/logs): só lê, não precisa de sessão.
  const SAUDE = /\/api\/health|\/nginx-health|\/controlo\/estado|GET \/estado|GET \/api\/admin\/health/;
  const hora = (iso) => {
    const d = new Date(iso);
    return isNaN(d) ? '' : d.toLocaleTimeString('pt-PT');
  };
  let logsTimer = null,
    logsALer = false;
  async function lerLogs() {
    if (logsALer) return;
    logsALer = true;
    const caixa = $('logsCaixa'),
      servico = $('logsServico').value,
      noFim = caixa.scrollTop + caixa.clientHeight >= caixa.scrollHeight - 30;
    try {
      const res = await fetch(
        urlControlo(`/controlo/logs?servico=${encodeURIComponent(servico)}&linhas=${$('logsLinhas').value}`),
        { cache: 'no-store' },
      );
      const d = await res.json().catch(() => ({ erro: 'HTTP ' + res.status }));
      if (!res.ok) throw new Error(d.erro || 'HTTP ' + res.status);
      const filtro = $('logsFiltro').value.trim().toLowerCase();
      const linhas = d.linhas.filter(
        (l) => !($('logsSemSaude').checked && SAUDE.test(l)) && (!filtro || l.toLowerCase().includes(filtro)),
      );
      caixa.innerHTML = linhas.length
        ? linhas
            .map((l) => {
              const m = l.match(/^(\S+Z)\s(.*)$/);
              const texto = (m ? m[2] : l).replace(/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}\S*\s+/, '');
              const cls = /error|fatal|exception|denied|aborting|\[ERROR\]/i.test(texto)
                ? 'l-erro'
                : /warn/i.test(texto)
                  ? 'l-aviso'
                  : '';
              return `<span class="l-hora">${escapeHtml(m ? hora(m[1]) : '')}</span> <span class="${cls}">${escapeHtml(texto)}</span>`;
            })
            .join('\n')
        : 'Sem linhas para mostrar (experimenta tirar o filtro).';
      $('logsInfo').textContent =
        `${servico} · ${linhas.length} de ${d.linhas.length} linhas · atualizado às ${new Date().toLocaleTimeString('pt-PT')}`;
      if (noFim) caixa.scrollTop = caixa.scrollHeight;
    } catch (e) {
      caixa.textContent =
        e.message === 'Failed to fetch' ? 'Sem ligação ao contentor «controlo».' : e.message;
    } finally {
      logsALer = false;
    }
  }
  $('logsAtualizar').onclick = lerLogs;
  for (const id of ['logsServico', 'logsLinhas', 'logsSemSaude'])
    $(id).addEventListener('change', () => {
      $('logsCaixa').scrollTop = 1e9;
      lerLogs();
    });
  $('logsFiltro').addEventListener('input', lerLogs);
  $('logsAuto').onchange = (e) => {
    clearInterval(logsTimer);
    logsTimer = e.target.checked ? setInterval(lerLogs, 2000) : null;
    if (e.target.checked) lerLogs();
  };
  lerLogs();
  definirAoVivo(true);
  $('contStart').onclick = iniciarContinuidade;
  $('contStop').onclick = pararContinuidade;
  selectEndpoint('health');
  updateCounts();
}

window.IADEPanel = {
  endpoints,
  suites,
  state,
  vars,
  suiteFns,
  request,
  api,
  runSuites,
  login,
  ensure,
  targetUrl,
  resolvePath,
  safe,
  checkNoSecrets,
  selectEndpoint,
  init,
};

// Cada ecrã está em vistas/<nome>.html (ver os data-vista no index.html). Têm de estar na página
// antes do init(), que liga os botões e campos deles.
async function carregarVistas() {
  const seccoes = [...document.querySelectorAll('[data-vista]')];
  await Promise.all(
    seccoes.map(async (seccao) => {
      const r = await fetch(seccao.dataset.vista);
      if (!r.ok) throw new Error(`HTTP ${r.status} em ${seccao.dataset.vista}`);
      seccao.innerHTML = await r.text();
    }),
  );
}

try {
  await carregarVistas();
  init();
} catch (e) {
  $('environmentWarning').textContent =
    'Não foi possível carregar os ecrãs do painel (' +
    e.message +
    '). Abre-o em https://localhost:8443/api/testar-api/.';
  $('environmentWarning').classList.remove('hidden');
}
