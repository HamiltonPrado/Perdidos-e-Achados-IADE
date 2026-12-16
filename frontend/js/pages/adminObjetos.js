import { requerAdmin } from '../utilities/auth.js';
import { montarAdminHeader } from '../components/adminHeader.js';
import { montarFooter } from '../components/footer.js';
import { adminService } from '../services/adminService.js';
import { esc, fotoVazia, formatarData, lerParametro } from '../utilities/tools.js';
import { etiquetaObjeto, etiquetaPedido } from '../utilities/adminTools.js';

const $ = (id) => document.getElementById(id);

const TITULOS = {
  todos: 'Todos os objetos',
  rececao: 'Objetos na receção',
  receber: 'Objetos por receber',
  pedidos: 'Pedidos de confirmação',
  devolvidos: 'Objetos devolvidos',
};

// Pedidos por validar primeiro, depois os aprovados (à espera de levantamento), depois o resto;
// dentro de cada grupo, os mais recentes primeiro.
const ORDEM_PEDIDO = { pendente: 0, aprovada: 1 };
const ordenarPedidos = (lista) => [...lista].sort((a, b) =>
  (ORDEM_PEDIDO[a.estado] ?? 2) - (ORDEM_PEDIDO[b.estado] ?? 2)
  || String(b.criadoEm).localeCompare(String(a.criadoEm)));

const foto = (src) => `<span class="linha-lista__foto">${src ? `<img src="${esc(src)}" alt="">` : fotoVazia()}</span>`;

if (requerAdmin()) {
  montarAdminHeader(lerParametro('separador') === 'pedidos' ? 'pedidos' : 'objetos');
  montarFooter();
  await iniciar();
}

async function iniciar() {
  const [objetos, pedidos, devolucoes] = await Promise.all([
    adminService.listarObjetos(),
    adminService.listarPedidos(),
    adminService.listarDevolucoes(),
  ]);

  const grupos = {
    todos: objetos.filter((o) => o.estado !== 'arquivado'),
    rececao: objetos.filter((o) => o.estado === 'por_reclamar' || o.estado === 'reclamado'),
    receber: objetos.filter((o) => o.estado === 'por_receber'),
    pedidos: ordenarPedidos(pedidos),
    devolvidos: devolucoes,
  };
  // Todos os contadores mostram quantos itens tem o separador; os pedidos por validar
  // (os que precisam de ação) ganham ainda um destaque à parte.
  const porValidar = pedidos.filter((p) => p.estado === 'pendente').length;
  document.querySelectorAll('[data-contagem]').forEach((el) => {
    el.textContent = grupos[el.dataset.contagem].length;
  });
  if (porValidar) {
    document.querySelector('[data-contagem="pedidos"]').insertAdjacentHTML('afterend',
      `<span class="separador__pendentes">${porValidar} por validar</span>`);
  }

  const publicado = lerParametro('publicado');
  if (publicado) {
    $('mensagem').textContent = `Objeto publicado com a referência ${publicado}. Já está visível no site.`;
    $('mensagem').hidden = false;
  }
  const arquivado = lerParametro('arquivado');
  if (arquivado) {
    $('mensagem').textContent = `Objeto ${arquivado} arquivado. Já não aparece aos alunos e a prateleira ficou livre.`;
    $('mensagem').hidden = false;
  }

  let atual = lerParametro('separador');
  if (!(atual in TITULOS)) atual = 'todos';

  function mostrar() {
    const termo = $('pesquisa').value.trim().toLowerCase();
    document.querySelectorAll('[data-separador]').forEach((b) => {
      b.classList.toggle('ativo', b.dataset.separador === atual);
      b.setAttribute('aria-selected', String(b.dataset.separador === atual));
    });
    $('titulo').textContent = TITULOS[atual];

    const textoDe = {
      pedidos: (p) => `${p.objeto} ${p.aluno?.nome} ${p.referencia ?? ''}`,
      devolvidos: (d) => `${d.item.titulo} ${d.entregueA?.nome} ${d.item.referencia}`,
    }[atual] ?? ((o) => `${o.titulo} ${o.referencia} ${o.publicadoPor?.nome ?? ''} ${o.entreguePor ?? ''} ${o.pontoRecolha ?? ''} ${o.estado === 'devolvido' ? '' : o.localizacaoStock ?? ''}`);
    const lista = grupos[atual].filter((x) => !termo || textoDe(x).toLowerCase().includes(termo));

    $('tabela').innerHTML = lista.length ? tabela(atual, lista) : '<div class="vazio"><p>Nada para mostrar aqui.</p></div>';
    const extra = atual === 'pedidos'
      ? ` · ${porValidar === 0 ? 'nenhum por validar' : `${porValidar} por validar`}`
      : '';
    $('contagem').textContent = `A mostrar ${lista.length} ${lista.length === 1 ? 'resultado' : 'resultados'}${extra}`;
  }

  document.querySelector('.separadores').addEventListener('click', (e) => {
    const botao = e.target.closest('[data-separador]');
    if (!botao) return;
    atual = botao.dataset.separador;
    history.replaceState(null, '', `objetos.html?separador=${atual}`);
    mostrar();
  });
  $('pesquisa').addEventListener('input', mostrar);
  mostrar();
}

function tabela(separador, lista) {
  if (separador === 'pedidos') {
    return `<table class="tabela">
      <thead><tr><th>Objeto · Aluno</th><th>Estado</th><th>Recebido</th><th></th></tr></thead>
      <tbody>${lista.map((p) => `
        <tr>
          <td><div class="tabela__objeto">${foto(p.foto)}<span><b>${esc(p.objeto)}</b><small>${esc(p.aluno?.nome)}${p.referencia ? ` · ${esc(p.referencia)}` : ''}</small></span></div></td>
          <td data-label="Estado">${etiquetaPedido(p)}</td>
          <td data-label="Recebido">${esc(formatarData(p.criadoEm))}</td>
          <td class="tabela__acao"><a class="tabela__link" href="pedido.html?id=${p.id}">Ver pedido →</a></td>
        </tr>`).join('')}</tbody></table>`;
  }

  if (separador === 'devolvidos') {
    return `<table class="tabela">
      <thead><tr><th>Objeto</th><th>Entregue a</th><th>Confirmado por</th><th>Data</th></tr></thead>
      <tbody>${lista.map((d) => `
        <tr>
          <td><div class="tabela__objeto">${foto(d.item.fotos[0])}<span><b><a class="tabela__link" href="objeto.html?id=${d.itemId}">${esc(d.item.titulo)}</a></b><small>${esc(d.item.referencia)}</small></span></div></td>
          <td data-label="Entregue a">${esc(d.entregueA?.nome)}</td>
          <td data-label="Confirmado por">${esc(d.confirmadoPor)}</td>
          <td data-label="Data">${esc(formatarData(d.devolvidoEm))}</td>
        </tr>`).join('')}</tbody></table>`;
  }

  return `<table class="tabela">
    <thead><tr><th>Objeto</th><th>Estado</th><th>Guardado em</th><th>Registado</th><th></th></tr></thead>
    <tbody>${lista.map((o) => `
      <tr>
        <td><div class="tabela__objeto">${foto(o.fotos[0])}<span><b>${esc(o.titulo)}</b><small>${esc(o.referencia)}</small></span></div></td>
        <td data-label="Estado">${etiquetaObjeto(o.estado)}</td>
        <td data-label="Guardado em">${guardadoEm(o)}</td>
        <td data-label="Registado">${esc(formatarData(o.recebidoEm ?? o.dataEncontrado))}</td>
        <td class="tabela__acao">${acaoObjeto(o)}</td>
      </tr>`).join('')}</tbody></table>`;
}

// Onde o objeto está fisicamente: ponto de recolha e prateleira. Não é o sítio onde foi
// encontrado (esse aparece no detalhe, em «Encontrado em»).
function guardadoEm(o) {
  if (o.estado === 'por_receber') return '<span class="tabela__vazio">Ainda não entregue</span>';
  // Devolvido: a base de dados guarda a prateleira antiga, mas ela já está livre.
  if (o.estado === 'devolvido') return '<span class="tabela__vazio">Devolvido ao dono</span>';
  const prateleira = o.localizacaoStock
    ? esc(o.localizacaoStock)
    : '<span class="tabela__vazio">sem prateleira</span>';
  return `<span>${o.pontoRecolha ? `${esc(o.pontoRecolha)} · ` : ''}${prateleira}</span>`;
}

function acaoObjeto(o) {
  if (o.estado === 'por_receber') return `<a class="tabela__link" href="entrada.html?id=${o.id}">Confirmar entrada →</a>`;
  return `<a class="tabela__link" href="objeto.html?id=${o.id}">Ver detalhes →</a>`;
}
