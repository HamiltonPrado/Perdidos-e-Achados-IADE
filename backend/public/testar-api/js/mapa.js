// Mapa ao vivo dos contentores (SVG): posições, grupos e ligações.

import { $, escapeHtml } from './comum.js';
import { avisoMaioria, docker, estadoDe, registarEventos } from './docker.js';

// Mapa por camadas, de cima para baixo: browser → nginx-front (site) e nginx-api (API) → réplicas (2 de cada) →
// base de dados (3 nós) → contentores de apoio. Caixas de 150×52, centradas nestas posições.
const CAIXA = { w: 150, h: 52 };

const POSICOES = {
  browser: [380, 40],
  'nginx-front': [185, 124],
  'nginx-api': [575, 124],
  frontend1: [105, 246],
  frontend2: [265, 246],
  api1: [495, 246],
  api2: [655, 246],
  galera1: [210, 380],
  galera2: [380, 380],
  galera3: [550, 380],
  autoheal: [210, 522],
  controlo: [380, 522],
  backup: [550, 522],
};

// Títulos no fundo de cada grupo, para as linhas (que entram por cima) nunca passarem por eles.
const GRUPOS = [
  { titulo: 'SITE · 2 RÉPLICAS', x: 16, y: 206, w: 338, h: 88, centro: true },
  { titulo: 'API · 2 RÉPLICAS', x: 406, y: 206, w: 338, h: 88, centro: true },
  { titulo: 'BASE DE DADOS · GALERA · 3 NÓS', x: 120, y: 336, w: 520, h: 126 },
  { titulo: 'APOIO', x: 120, y: 478, w: 520, h: 94, classe: 'apoio' },
];

const SUBTITULOS = {
  browser: 'localhost:8443',
  'nginx-front': 'entrada · site',
  'nginx-api': 'API · :8081',
  controlo: 'este painel',
  frontend1: 'nginx · site',
  frontend2: 'nginx · site',
  api1: 'Apache + PHP',
  api2: 'Apache + PHP',
  autoheal: 'vigia',
  backup: 'cópias de hora a hora',
};

// Ligações em ângulo reto (sem cruzamentos): cada nginx distribui pelas suas 2 réplicas;
// cada api liga aos 3 nós da BD (o nó em uso fica destacado); a replicação entre os 3 nós é desenhada por baixo deles.
const topo = (n) => POSICOES[n][1] - CAIXA.h / 2,
  base = (n) => POSICOES[n][1] + CAIXA.h / 2,
  cx = (n) => POSICOES[n][0];

const cotovelo = (a, b, yMeio) => `M${cx(a)},${base(a)} V${yMeio} H${cx(b)} V${topo(b)}`;

const arco = (a, b, fundo) => `M${cx(a)},${base(a)} C${cx(a)},${fundo} ${cx(b)},${fundo} ${cx(b)},${base(b)}`;

function desenharMapa() {
  const est = Object.fromEntries(Object.keys(POSICOES).map((n) => [n, estadoDe(n)]));
  const vivo = (n) => est[n].cls === 'ok';
  const linha = (d, cls) => `<path class="aresta ${cls}" d="${d}"/>`;
  const fluxo = (a, b) => (vivo(a) && vivo(b) ? 'ativa' : 'tracejada');
  const emUso = docker.cluster?.bd_em_uso,
    NOS_BD = ['galera1', 'galera2', 'galera3'],
    BARRAMENTO = 324;
  const conhecido = !!(emUso && POSICOES[emUso]),
    recebe = (g) => (conhecido ? emUso === g : true);
  const linhas = [
    linha(
      `M${cx('browser')},${base('browser')} V82 H${cx('nginx-front')} V${topo('nginx-front')}`,
      fluxo('browser', 'nginx-front'),
    ),
    // O nginx-front passa /api/ ao nginx-api (linha horizontal entre os dois).
    linha(
      `M${cx('nginx-front') + CAIXA.w / 2},${POSICOES['nginx-front'][1]} H${cx('nginx-api') - CAIXA.w / 2}`,
      fluxo('nginx-front', 'nginx-api'),
    ),
    ...['frontend1', 'frontend2'].map((n) => linha(cotovelo('nginx-front', n, 180), fluxo('nginx-front', n))),
    ...['api1', 'api2'].map((n) => linha(cotovelo('nginx-api', n, 180), fluxo('nginx-api', n))),
    // Cada api conhece os 3 nós (DB_HOST=galera1,galera2,galera3): as duas descem até um barramento por cima
    // do grupo da BD, que desce a cada nó. Com a sessão da equipa sabe-se o nó em uso: só esse fica com a linha
    // animada e os outros a verde-claro (alternativas prontas). Sem sessão não se sabe qual é (cada réplica da
    // api fica no último nó que lhe funcionou), por isso o fluxo segue para todos os nós a funcionar.
    // Nó em baixo: linha tracejada.
    ...['api1', 'api2'].map((n) =>
      linha(
        `M${cx(n)},${base(n)} V312 H380 V${BARRAMENTO}`,
        vivo(n) && NOS_BD.some(vivo) ? 'ativa' : 'tracejada',
      ),
    ),
    ...[
      ['galera1', cx('galera1')],
      ['galera3', cx('galera3')],
    ].map(([g, x]) =>
      linha(
        `M380,${BARRAMENTO} H${x}`,
        vivo(g) && recebe(g) ? 'ativa' : NOS_BD.some(vivo) ? 'possivel' : 'tracejada',
      ),
    ),
    ...NOS_BD.map((g) =>
      linha(
        `M${cx(g)},${BARRAMENTO} V${topo(g)}`,
        vivo(g) && recebe(g) ? 'ativa' : vivo(g) ? 'possivel' : 'tracejada',
      ),
    ),
    ...[
      ['galera1', 'galera2', 426],
      ['galera2', 'galera3', 426],
      ['galera1', 'galera3', 440],
    ].map(([a, b, f]) => linha(arco(a, b, f), 'rep ' + (vivo(a) && vivo(b) ? 'ativa' : 'tracejada'))),
  ].join('');
  const grupos = GRUPOS.map(
    (g) =>
      `<g class="grupo ${g.classe || ''}"><rect x="${g.x}" y="${g.y}" width="${g.w}" height="${g.h}"/><text x="${g.centro ? g.x + g.w / 2 : g.x + 14}" y="${g.y + g.h - 9}" text-anchor="${g.centro ? 'middle' : 'start'}">${g.titulo}</text></g>`,
  ).join('');
  const caixas = Object.entries(POSICOES)
    .map(([n, [x, y]]) => {
      const e = est[n];
      return `<g class="caixa ${e.cls}${e.uso ? ' uso' : ''}"><rect x="${x - CAIXA.w / 2}" y="${y - CAIXA.h / 2}" width="${CAIXA.w}" height="${CAIXA.h}"/><text class="nome" x="${x}" y="${y - 3}" text-anchor="middle">${n}</text><text class="sub" x="${x}" y="${y + 15}" text-anchor="middle">${escapeHtml(e.sub)}</text></g>`;
    })
    .join('');
  $('mapa').innerHTML =
    `<svg viewBox="0 0 760 580" role="img" aria-label="Mapa dos contentores Docker e das ligações entre eles">${grupos}${linhas}${caixas}</svg>`;
  const permitidos = docker.controlo?.permitidos || [];
  $('mapaAcoes').innerHTML = permitidos.length
    ? permitidos
        .map((n) => {
          const e = est[n],
            corre = e.c?.estado === 'running';
          const pill = e.cls === 'ok' ? 'green' : e.cls === 'parado' ? 'red' : 'amber';
          return `<div class="acao"><div class="row between"><strong>${escapeHtml(n)}</strong><span class="pill ${pill}">${escapeHtml(e.sub)}</span></div><div class="row" style="margin-top:7px"><button class="quiet" data-acao="parar" data-servico="${n}" ${corre ? '' : 'disabled'}>Parar</button><button class="quiet" data-acao="crash" data-servico="${n}" ${corre ? '' : 'disabled'}>Crash</button><button class="quiet" data-acao="arrancar" data-servico="${n}" ${corre ? 'disabled' : ''}>Arrancar</button></div></div>`;
        })
        .join('')
    : '<p class="hint">Sem ligação ao contentor «controlo». Abre o painel em https://localhost:8443/api/testar-api/ com o Docker a correr.</p>';
  avisoMaioria(est);
  registarEventos(est);
}

export { POSICOES, SUBTITULOS, desenharMapa };
