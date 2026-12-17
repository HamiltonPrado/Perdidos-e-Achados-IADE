// Execução das suites: passos, verificações, pausa/paragem e relatório exportado.

import {
  $,
  escapeHtml,
  safe,
  showView,
  state,
  targetUrl,
  toast,
  today,
  updateCounts,
  vars,
} from '../comum.js';
import { urlControlo } from '../docker.js';
import { showResponse } from '../explorador.js';
import { suiteFns } from './suites.js';

const suites = [
  {
    id: 'read',
    n: '01',
    name: 'Consultas e permissões',
    text: 'PHP, MySQL, referências, catálogos, conta, reclamações e bloqueios da área da equipa.',
    tag: 'Sem criar artigos',
  },
  {
    id: 'lifecycle',
    n: '02',
    name: 'Percurso completo',
    text: 'Perdido + achado do aluno → receção → reclamação → aprovação → código → entrega.',
    tag: 'Cria 2 artigos, 1 reclamação e 1 entrega',
  },
  {
    id: 'refusal',
    n: '03',
    name: 'Recusa e nova tentativa',
    text: 'Recusa uma reclamação de teste, confirma o motivo e verifica que não há novo envio nem código.',
    tag: 'Cria 1 achado e 1 reclamação',
  },
  {
    id: 'photos',
    n: '04',
    name: 'Fotografias e receção',
    text: 'Adiciona, lista, lê e remove um PNG. Depois da receção, verifica o bloqueio ao aluno.',
    tag: 'Cria 1 achado; fotografia gerada no painel',
  },
  {
    id: 'management',
    n: '05',
    name: 'Gestão e entrega manual',
    text: 'Edição, arquivo, resolução de um perdido e entrega manual com prevenção de duplicados.',
    tag: 'Cria 4 artigos e 1 entrega',
  },
  {
    id: 'ai',
    n: '06',
    name: 'IA e notificações',
    text: 'Cria descrições semelhantes e observa análise e notificação durante até 45 segundos.',
    tag: 'Precisa do worker Python; cria 2 artigos',
  },
];

function renderChecks() {
  const box = $('checks');
  if (!state.checks.length) return;
  box.className = 'checks';
  box.innerHTML = state.checks
    .map(
      (c) =>
        `<div class="check ${c.status}"><span class="badge">${c.status === 'pass' ? 'PASSOU' : c.status === 'fail' ? 'FALHOU' : c.status === 'info' ? 'INFO' : '—'}</span><div><strong>${escapeHtml(c.name)}</strong><div class="detail">${escapeHtml(c.detail)}</div></div></div>`,
    )
    .join('');
  updateCounts();
}

function addCheck(status, name, detail) {
  state.checks.push({ status, name, detail, suite: state.activeSuite, time: new Date().toISOString() });
  renderChecks();
}

class Skip extends Error {}

async function step(ctx, name, fn) {
  if (state.stopping) throw new DOMException('Execução interrompida.', 'AbortError');
  $('runDetail').textContent = name;
  try {
    const detail = await fn();
    addCheck('pass', name, detail || 'Condições verificadas.');
    return detail;
  } catch (error) {
    if (state.stopping || (error.name === 'AbortError' && state.stopping)) throw error;
    if (error instanceof Skip) {
      addCheck('skip', name, error.message);
      return null;
    }
    addCheck('fail', name, error.record?.data?.erro || error.message);
    ctx.failed = true;
    throw error;
  }
}

async function pause(ms) {
  await new Promise((resolve) => setTimeout(resolve, ms));
  if (state.stopping) throw new DOMException('Execução interrompida.', 'AbortError');
}

function busy(value) {
  state.busy = value;
  document
    .querySelectorAll(
      '[data-suite],#runAll,#sendBtn,#loginStudent,#loginAdmin,#logoutBtn,#connectBtn,#demoAccounts,#clearHistory',
    )
    .forEach((b) => (b.disabled = value));
  $('stopBtn').disabled = !value;
  for (const id of [
    'baseUrl',
    'studentEmail',
    'studentPassword',
    'adminEmail',
    'adminPassword',
    'categoryId',
    'locationId',
    'pointId',
  ])
    $(id).disabled = value;
}

// No fim de cada cenário, apaga o que ele criou (objetos «[LAB <execução>] …» e o que depende deles)
// através do contentor «controlo». Com a caixa desligada, ou sem o controlo, os registos ficam.
async function registosDeTeste(ctx) {
  const lista = ctx.created.map((x) => x.tipo + ' #' + x.id).join(' · ');
  if (!$('limparTestes').checked) {
    addCheck('info', 'Registos de teste · ' + ctx.run, lista + '. Mantidos na base de dados.');
    return;
  }
  try {
    const res = await fetch(urlControlo('/controlo/limpar-testes'), {
      method: 'POST',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json', 'X-Controlo': '1' },
      body: JSON.stringify({ execucao: ctx.run }),
    });
    const d = await res.json().catch(() => ({ erro: 'HTTP ' + res.status }));
    if (!res.ok) throw new Error(d.erro || 'HTTP ' + res.status);
    addCheck(
      'info',
      'Registos de teste apagados · ' + ctx.run,
      `${d.objetos} objeto(s) e o que dependia deles (${lista}).`,
    );
  } catch (e) {
    const motivo = e.message === 'Failed to fetch' ? 'sem ligação ao contentor «controlo»' : e.message;
    addCheck(
      'info',
      'Registos de teste · ' + ctx.run,
      `${lista}. Não foram apagados (${motivo}): ficam na base de dados.`,
    );
  }
}

async function runSuites(ids) {
  if (state.busy) return;
  showView('tests');
  state.stopping = false;
  busy(true);
  let done = 0;
  try {
    targetUrl('/api/health');
    for (const id of ids) {
      if (state.stopping) break;
      state.activeSuite = id;
      const s = suites.find((x) => x.id === id);
      const ctx = {
        run: today().replaceAll('-', '') + '-' + crypto.getRandomValues(new Uint32Array(1))[0].toString(36),
        created: [],
        failed: false,
      };
      $('runTitle').textContent = s.name;
      $('progressFill').style.width = Math.round((done / ids.length) * 100) + '%';
      try {
        await suiteFns[id](ctx);
      } catch (e) {
        if (state.stopping) throw e;
        addCheck(
          'skip',
          'Restantes verificações de «' + s.name + '»',
          'Interrompidas porque uma condição necessária falhou.',
        );
      } finally {
        if (ctx.created.length) await registosDeTeste(ctx);
      }
      done++;
      $('progressFill').style.width = Math.round((done / ids.length) * 100) + '%';
    }
    $('runTitle').textContent = state.stopping ? 'Execução interrompida' : 'Execução terminada';
    $('runDetail').textContent =
      'Consulta os resultados e exporta o relatório.' +
      ($('limparTestes').checked
        ? ' Os registos de teste foram apagados no fim de cada cenário.'
        : ' Os registos de teste mantêm-se.');
  } catch (e) {
    if (!state.stopping) {
      addCheck('fail', 'Iniciar execução', e.message);
      toast(e.message);
    } else
      addCheck(
        'skip',
        'Execução interrompida',
        'O pedido em curso pode ter sido processado. Consulta o histórico antes de repetir.',
      );
    $('runTitle').textContent = state.stopping ? 'Execução interrompida' : 'Não foi possível executar';
  } finally {
    state.activeSuite = '';
    state.stopping = false;
    busy(false);
    updateCounts();
  }
}

async function single(action) {
  if (state.busy) return;
  state.stopping = false;
  busy(true);
  try {
    await action();
  } catch (e) {
    if (e.record) showResponse(e.record);
    toast(e.record?.data?.erro || e.message);
  } finally {
    state.stopping = false;
    busy(false);
  }
}

function exportReport() {
  const report = {
    titulo: 'IADE · Relatório de testes da API',
    versao_painel: 'rececao-admin-2026-11-01',
    data: new Date().toISOString(),
    backend: $('baseUrl').value,
    limites: [
      'Não é um teste de concorrência nem de failover.',
      'Não valida isolamento entre dois alunos.',
      'A bateria principal não cobre reenvio após alteração da pergunta nem reabertura de recusadas.',
      'O cenário da IA não consulta a fila nem identifica o candidato da notificação.',
    ],
    verificacoes: state.checks,
    pedidos: state.requests.map((r) => ({
      id: r.id,
      hora: r.time,
      metodo: r.method,
      caminho: r.displayPath,
      perfil: r.role,
      cenario: r.suite,
      status: r.status,
      duracao_ms: r.ms,
      resposta: safe(r.data),
    })),
    variaveis: safe(vars),
  };
  const url = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'IADE_relatorio_' + today() + '.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export { Skip, exportReport, pause, runSuites, single, step, suites };
