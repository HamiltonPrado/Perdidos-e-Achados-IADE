// Contentores Docker: estado do cluster, ações (parar/crash/arrancar), avisos e teste de continuidade.

import { $, escapeHtml, state, targetUrl, toast, updateSession } from './comum.js';
import { POSICOES, SUBTITULOS, desenharMapa } from './mapa.js';
import { ensure } from './pedidos.js';

const comandosDocker = [
  ['Ver o estado dos contentores', 'docker compose ps'],
  ['Parar um nó de forma ordenada', 'docker compose stop galera1'],
  ['Voltar a ligar esse nó', 'docker compose start galera1'],
  ['Crash de um nó (sem aviso)', 'docker kill --signal=SIGKILL $(docker compose ps -q galera2)'],
  ['Voltar a ligar o nó do crash', 'docker compose start galera2'],
  ['Parar uma réplica da api (a api2 continua: o site não para)', 'docker compose stop api1'],
  ['Voltar a ligar essa réplica', 'docker compose start api1'],
  ['Parar uma réplica do frontend (a frontend2 continua)', 'docker compose stop frontend1'],
  ['Recuperar depois de um crash dos 3 nós', 'sh docker/galera/recuperar-cluster.sh'],
];

const docker = { auto: null, aLer: false, correr: false, ticks: [] };

const esperarMs = (ms) => new Promise((r) => setTimeout(r, ms));

async function lerCluster() {
  // Durante os testes automáticos não lê o cluster: o login da equipa trocaria a sessão a meio de um teste.
  if (docker.aLer || state.busy) return;
  docker.aLer = true;
  try {
    await ensure('admin');
    const res = await fetch(targetUrl('/api/health/cluster'), {
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });
    const data = await res
      .json()
      .catch(() => ({ erro: 'Resposta inválida do servidor (HTTP ' + res.status + ').' }));
    if (res.status === 401) {
      state.user = null;
      state.csrf = '';
      updateSession();
    }
    renderCluster(res.ok ? data : null, res.ok ? '' : data.erro || 'HTTP ' + res.status);
  } catch (e) {
    renderCluster(
      null,
      e.message === 'Failed to fetch' || e.message === 'Load failed'
        ? 'Sem resposta do servidor (nginx ou api em baixo?).'
        : e.record?.data?.erro || e.message,
    );
  } finally {
    docker.aLer = false;
  }
}

function renderCluster(d, erro) {
  docker.cluster = d;
  const resumo = $('clusterResumo');
  if (!d) {
    resumo.innerHTML = `<span class="pill red">${escapeHtml(erro)}</span>`;
    $('clusterNos').innerHTML =
      `<p class="hint">Sem dados dos nós neste momento: a API não conseguiu ler a base de dados. O estado de cada contentor continua visível no mapa acima.</p>`;
    return;
  }
  const r = d.resumo,
    pill = (cls, txt) => `<span class="pill ${cls}">${escapeHtml(txt)}</span>`;
  resumo.innerHTML = [
    pill(r.acessiveis === r.total ? 'green' : 'red', `${r.acessiveis}/${r.total} nós a responder`),
    d.tipo === 'galera'
      ? pill(r.sincronizados === r.total ? 'green' : 'amber', `${r.sincronizados}/${r.total} sincronizados`)
      : '',
    r.acessiveis > 1
      ? pill(r.dados_iguais ? 'green' : 'red', r.dados_iguais ? 'Dados iguais em todos' : 'DADOS DIFERENTES')
      : '',
    pill('', `api: ${d.api}`),
    pill('', `BD em uso: ${d.bd_em_uso}`),
    `<span class="hint">às ${escapeHtml(new Date(d.verificado_em).toLocaleTimeString('pt-PT'))}</span>`,
  ].join('');
  $('clusterNos').innerHTML = d.nos
    .map((n) => {
      const g = n.galera;
      let cls = '',
        estado;
      if (!n.acessivel) {
        cls = 'down';
        estado = pill('red', 'Sem resposta');
      } else if (g && !(g.cluster_status === 'Primary' && g.local_state === 'Synced')) {
        cls = 'warn';
        estado = pill('amber', `${g.local_state || '?'} · ${g.cluster_status || '?'}`);
      } else estado = pill('green', g ? 'Synced · Primary' : n.so_leitura ? 'Só leitura' : 'A funcionar');
      const linhas = [
        ['Servidor', n.servidor || '—'],
        g && ['Nós no cluster', g.cluster_size],
        g && ['Última transação', g.last_committed],
        n.dados && ['Artigos', n.dados.artigos],
        n.dados && ['Users', n.dados.users],
        n.dados && ['Reclamações', n.dados.reclamacoes],
        ['Latência', n.latencia_ms + ' ms'],
      ].filter(Boolean);
      return `<article class="card node ${cls}"><div class="row between"><h3>${escapeHtml(n.host)}</h3>${n.em_uso ? '<span class="tag-uso">em uso</span>' : ''}</div><div style="margin-top:9px">${estado}</div><dl>${linhas.map(([k, v]) => `<dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd>`).join('')}</dl>${n.erro ? `<p class="hint">${escapeHtml(n.erro)}</p>` : ''}</article>`;
    })
    .join('');
}

// O contentor «controlo» vive em /controlo/ (fora de /api/), no mesmo endereço do painel.
const urlControlo = (caminho) =>
  new URL(
    caminho,
    $('baseUrl')
      .value.trim()
      .replace(/\/+$/, '')
      .replace(/\/api$/, '') + '/',
  ).href;

async function lerControlo() {
  try {
    const res = await fetch(urlControlo('/controlo/estado'), {
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    docker.controlo = await res.json();
  } catch (e) {
    docker.controlo = null;
  }
}

function estadoDe(nome) {
  if (nome === 'browser') return { cls: 'ok', sub: SUBTITULOS.browser };
  const c = docker.controlo?.servicos?.find((x) => x.servico === nome);
  if (!c) return { cls: 'neutro', sub: docker.controlo ? 'não existe' : 'sem informação' };
  if (c.estado !== 'running')
    return { cls: 'parado', sub: c.estado === 'restarting' ? 'a reiniciar' : 'parado', c };
  if (nome.startsWith('galera')) {
    const n = docker.cluster?.nos?.find((x) => x.host === nome),
      g = n?.galera;
    if (n && !n.acessivel)
      return { cls: c.saude === 'healthy' ? 'aviso' : 'aviso', sub: 'a arrancar / sem resposta', c };
    if (g && !(g.local_state === 'Synced' && g.cluster_status === 'Primary'))
      return {
        cls: 'aviso',
        sub:
          g.cluster_status === 'Primary' && /Donor/.test(g.local_state || '')
            ? 'a enviar dados a outro nó'
            : `${g.local_state || '?'} · ${g.cluster_status || '?'}`,
        c,
      };
    if (g)
      return {
        cls: 'ok',
        sub: `Synced · ${g.cluster_size} nós${n.em_uso ? ' · em uso' : ''}`,
        c,
        uso: n.em_uso,
      };
  }
  if (c.saude === 'starting') return { cls: 'aviso', sub: 'a arrancar', c };
  if (c.saude === 'unhealthy')
    return {
      cls: 'aviso',
      sub: nome.startsWith('galera')
        ? 'sem maioria / a sincronizar'
        : nome.startsWith('api')
          ? 'sem base de dados'
          : 'unhealthy',
      c,
    };
  return { cls: 'ok', sub: SUBTITULOS[nome] || 'a funcionar', c };
}

function avisoMaioria(est) {
  const aviso = $('mapaAviso');
  if (!docker.controlo) {
    aviso.classList.add('hidden');
    return;
  }
  // Contam para a maioria os nós no grupo Primary, mesmo ocupados a enviar dados a outro (Donor).
  const nos = ['galera1', 'galera2', 'galera3'],
    naMaioria = (n) =>
      est[n].cls === 'ok' ||
      docker.cluster?.nos?.find((x) => x.host === n)?.galera?.cluster_status === 'Primary',
    bons = nos.filter(naMaioria),
    ligados = nos.filter((n) => est[n].c?.estado === 'running'),
    parados = nos.filter((n) => est[n].c && est[n].c.estado !== 'running');
  if (bons.length >= 2) {
    aviso.classList.add('hidden');
    return;
  }
  aviso.innerHTML =
    `<strong>Sem maioria: só ${bons.length} de 3 nós Galera ${bons.length === 1 ? 'está' : 'estão'} a funcionar.</strong> O cluster recusa escritas e o site responde 503 — de propósito: um nó sozinho não sabe se os outros morreram ou se só deixou de os ver, e parar evita dados diferentes entre nós.<br>` +
    (parados.length && docker.controlo?.arbitro?.ativo
      ? `<b>O árbitro do Docker está a confirmar:</b> se ${parados.map(escapeHtml).join(' e ')} continuarem parados, reativa o cluster no nó que sobrou dentro de ~15 s. Também podes arrancar um deles. `
      : parados.length
        ? `Para recuperar, <b>arranca o último nó que caiu</b> (${parados.map(escapeHtml).join(' ou ')}). `
        : `Os nós estão ligados mas ainda sem maioria: espera uns segundos. `) +
    `Se ficarem amarelos mais de um minuto com os 3 ligados, corre <code>sh docker/galera/recuperar-cluster.sh</code> no terminal.`;
  aviso.classList.remove('hidden');
}

function registarEventos(est) {
  const agora = {
    bd: docker.cluster?.bd_em_uso || null,
    tamanho: docker.cluster?.nos?.find((n) => n.galera)?.galera?.cluster_size ?? null,
    ...Object.fromEntries(Object.entries(est).map(([n, e]) => [n, e.sub])),
  };
  const antes = docker.ultimoEstado;
  docker.ultimoEstado = agora;
  if (!antes) {
    docker.ultimaDecisao = docker.controlo?.arbitro?.ultima_decisao?.hora ?? null;
    return;
  }
  const novos = [];
  for (const n of Object.keys(POSICOES))
    if (antes[n] !== agora[n] && n !== 'browser') novos.push(`${n}: ${antes[n]} → ${agora[n]}`);
  if (agora.bd && antes.bd !== agora.bd)
    novos.push(`O PHP passou a usar o ${agora.bd}${antes.bd ? ' (antes: ' + antes.bd + ')' : ''}`);
  if (antes.tamanho !== agora.tamanho && agora.tamanho !== null)
    novos.push(`O cluster Galera tem agora ${agora.tamanho} nó(s)`);
  const decisao = docker.controlo?.arbitro?.ultima_decisao;
  if (decisao && decisao.hora !== docker.ultimaDecisao) {
    if (docker.ultimaDecisao !== undefined) novos.unshift('Árbitro: ' + decisao.mensagem);
    docker.ultimaDecisao = decisao.hora;
  }
  if (!novos.length) return;
  docker.eventos = [...novos.map((t) => ({ t: new Date(), texto: t })), ...(docker.eventos || [])].slice(
    0,
    40,
  );
  $('mapaEventos').innerHTML = docker.eventos
    .map(
      (e) => `<div><time>${e.t.toLocaleTimeString('pt-PT')}</time><span>${escapeHtml(e.texto)}</span></div>`,
    )
    .join('');
}

async function cicloMapa() {
  if (docker.aCiclar) return;
  docker.aCiclar = true;
  try {
    await Promise.allSettled([lerControlo(), lerCluster()]);
    desenharMapa();
    $('mapaPill').textContent = 'Ao vivo · ' + new Date().toLocaleTimeString('pt-PT');
    $('mapaPill').className = 'pill green';
  } finally {
    docker.aCiclar = false;
  }
}

function definirAoVivo(ligado) {
  clearInterval(docker.auto);
  docker.auto = ligado ? setInterval(cicloMapa, 2000) : null;
  $('mapaAoVivo').checked = ligado;
  $('clusterAuto').checked = ligado;
  if (ligado) cicloMapa();
  else {
    $('mapaPill').textContent = 'Parado';
    $('mapaPill').className = 'pill';
  }
}

async function executarAcao(servico, acao) {
  if (acao === 'parar' && servico.startsWith('api'))
    toast(
      `Com a ${servico} parada, o nginx-api manda os pedidos para a outra réplica: o site continua a funcionar.`,
    );
  if (acao === 'parar' && servico.startsWith('frontend'))
    toast(`Com o ${servico} parado, a outra réplica serve o site: continua a abrir.`);
  if ((acao === 'parar' || acao === 'crash') && servico.startsWith('galera')) {
    const emBaixo = ['galera1', 'galera2', 'galera3'].filter(
      (n) =>
        n !== servico &&
        estadoDe(n).cls !== 'ok' &&
        docker.cluster?.nos?.find((x) => x.host === n)?.galera?.cluster_status !== 'Primary',
    );
    if (
      emBaixo.length &&
      !confirm(
        `O ${emBaixo.join(' e o ')} já está em baixo. Desligar também o ${servico} deixa o cluster sem maioria: o site para (503) até um deles voltar. Continuar?`,
      )
    ) {
      cicloMapa();
      return;
    }
  }
  try {
    const res = await fetch(urlControlo('/controlo/acao'), {
      method: 'POST',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json', 'X-Controlo': '1' },
      body: JSON.stringify({ servico, acao }),
    });
    const d = await res.json().catch(() => ({ erro: 'HTTP ' + res.status }));
    if (!res.ok) throw new Error(d.erro || 'HTTP ' + res.status);
    docker.eventos = [
      { t: new Date(), texto: `Pedido ao Docker: ${acao} ${servico} (${d.mensagem})` },
      ...(docker.eventos || []),
    ];
    toast(`${acao[0].toUpperCase() + acao.slice(1)} ${servico}: ${d.mensagem}`);
  } catch (e) {
    toast(e.message === 'Failed to fetch' ? 'Sem ligação ao contentor «controlo».' : e.message);
  }
  cicloMapa();
}

async function iniciarContinuidade() {
  if (docker.correr) return;
  try {
    await ensure('admin');
  } catch (e) {
    toast(e.record?.data?.erro || e.message);
    return;
  }
  docker.correr = true;
  docker.ticks = [];
  $('contStart').disabled = true;
  $('contStop').disabled = false;
  renderContinuidade();
  while (docker.correr) {
    const t0 = Date.now();
    let ok = false,
      status = 0;
    try {
      const res = await fetch(targetUrl('/api/me'), {
        credentials: 'same-origin',
        cache: 'no-store',
        signal: AbortSignal.timeout(5000),
      });
      status = res.status;
      ok = res.ok;
    } catch {}
    docker.ticks.push({ ok, status, t: t0, ms: Date.now() - t0 });
    renderContinuidade();
    await esperarMs(Math.max(0, 1000 - (Date.now() - t0)));
  }
}

function pararContinuidade() {
  docker.correr = false;
  $('contStart').disabled = false;
  $('contStop').disabled = true;
  renderContinuidade();
}

function renderContinuidade() {
  const t = docker.ticks,
    falhas = t.filter((x) => !x.ok).length;
  let maior = 0,
    inicio = null;
  for (const x of t) {
    if (!x.ok) {
      inicio ??= x.t;
      maior = Math.max(maior, Math.round((x.t + x.ms - inicio) / 1000));
    } else inicio = null;
  }
  $('contTotal').textContent = t.length;
  $('contFalhas').textContent = falhas;
  $('contParagem').textContent = maior + ' s';
  const ultimo = t.at(-1),
    p = $('contPill');
  p.textContent = !docker.correr ? 'Parado' : ultimo && !ultimo.ok ? 'A falhar' : 'A correr';
  p.className = 'pill' + (!docker.correr ? '' : ultimo && !ultimo.ok ? ' red' : ' green');
  $('contStrip').innerHTML = t
    .slice(-150)
    .map(
      (x) =>
        `<span class="tick ${x.ok ? 'ok' : 'fail'}" title="${new Date(x.t).toLocaleTimeString('pt-PT')} · HTTP ${x.status || 'sem resposta'} · ${x.ms} ms"></span>`,
    )
    .join('');
  $('contUltimo').textContent = ultimo
    ? `Último pedido: ${new Date(ultimo.t).toLocaleTimeString('pt-PT')} · HTTP ${ultimo.status || 'sem resposta'} · ${ultimo.ms} ms`
    : '';
}

export {
  avisoMaioria,
  cicloMapa,
  comandosDocker,
  definirAoVivo,
  docker,
  estadoDe,
  executarAcao,
  iniciarContinuidade,
  lerCluster,
  pararContinuidade,
  registarEventos,
  urlControlo,
};
