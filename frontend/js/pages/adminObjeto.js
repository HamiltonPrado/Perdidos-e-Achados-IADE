import { requerAdmin } from '../utilities/auth.js';
import { montarAdminHeader } from '../components/adminHeader.js';
import { montarFooter } from '../components/footer.js';
import { adminService } from '../services/adminService.js';
import { esc, fotoVazia, formatarData, formatarDataLonga, iniciais, lerParametro } from '../utilities/tools.js';
import { mostrarAviso } from '../components/avisoFlutuante.js';
import { etiquetaSemelhanca } from '../utilities/semelhanca.js';
import { etiquetaObjeto, etiquetaPedido } from '../utilities/adminTools.js';

const $ = (id) => document.getElementById(id);

// Procuras de alunos parecidas com este objeto (secção «Procuras parecidas»): se a entrega for
// a um destes alunos, a procura dele fica resolvida na mesma operação.
let procurasDoObjeto = [];

if (requerAdmin()) {
  montarAdminHeader('objetos');
  montarFooter();
  await iniciar();
}

async function iniciar() {
  const item = await adminService.getObjeto(lerParametro('id'));
  if (!item) {
    $('nao-encontrado').hidden = false;
    return;
  }

  const [pedidos, devolucoes] = await Promise.all([adminService.listarPedidos(), adminService.listarDevolucoes()]);
  const doObjeto = pedidos.filter((p) => p.itemId === item.id);
  const devolucao = devolucoes.find((d) => d.itemId === item.id);
  const recebido = item.estado !== 'por_receber';

  document.title = `${item.titulo} · Receção · Perdidos & Achados`;
  $('referencia').textContent = `Objeto · ${item.referencia}`;
  $('titulo').textContent = item.titulo;
  $('estado').innerHTML = etiquetaObjeto(item.estado);
  if (!recebido) {
    $('botao-entrada').href = `entrada.html?id=${item.id}`;
    $('botao-entrada').hidden = false;
  }
  // Editar: só objetos na receção (os por receber completam-se em «Confirmar entrada»).
  // Arquivar: qualquer objeto ainda ativo (na receção ou por receber).
  if (item.estado === 'por_reclamar') {
    $('botao-entrega').hidden = false;
    ligarEntrega(item, doObjeto);
  }
  if (item.estado === 'por_reclamar') {
    $('botao-editar').href = `publicar.html?id=${item.id}`;
    $('botao-editar').hidden = false;
  }
  if (item.estado === 'por_reclamar' || item.estado === 'por_receber') {
    $('botao-arquivar').hidden = false;
    $('botao-arquivar').addEventListener('click', () => arquivar(item, doObjeto));
  }

  const aviso = lerParametro('aviso');
  if (aviso === 'editado') mostrarAviso('Alterações guardadas.');
  if (aviso === 'sem-alteracoes') mostrarAviso('Não havia nada para alterar.');
  if (aviso === 'entregue') mostrarAviso('Entrega registada. O objeto passou para Devolvidos.');
  if (aviso) history.replaceState(null, '', `objeto.html?id=${item.id}`);

  $('foto').innerHTML = item.fotos[0] ? `<img src="${esc(item.fotos[0])}" alt="Foto do objeto">` : fotoVazia();
  $('descricao').textContent = item.descricao || 'Sem descrição.';
  $('categoria').textContent = item.categoria || '—';
  $('encontrado').innerHTML = `${esc(item.local)}<span>${esc(formatarDataLonga(item.dataEncontrado))}</span>`;
  $('registado-por').textContent = item.publicadoPor?.nome ?? '—';

  const guardado = recebido && item.estado !== 'devolvido';
  $('prateleira').textContent = guardado ? item.localizacaoStock || '—' : item.estado === 'devolvido' ? 'Libertada (devolvido)' : 'Ainda não entregue';
  $('ponto').textContent = recebido ? item.pontoRecolha || '—' : '—';
  $('recebido').textContent = recebido && item.recebidoEm ? formatarDataLonga(item.recebidoEm) : '—';
  $('pergunta').textContent = item.pergunta || 'Ainda sem pergunta: é definida ao confirmar a entrada.';
  $('resposta').innerHTML = item.respostaEsperada ? `Resposta esperada: <b>${esc(item.respostaEsperada)}</b>` : '';
  $('observacoes').textContent = item.observacoes || '—';
  // Só nos objetos que a equipa publicou (quem os trouxe à receção); os dos alunos têm «Registado por».
  $('bloco-entregue').hidden = !item.entreguePor;
  $('entregue-por').textContent = item.entreguePor;

  $('pedidos').innerHTML = doObjeto.length
    ? doObjeto.map((p) => `
      <a href="pedido.html?id=${p.id}" class="linha-lista">
        <span class="avatar">${esc(iniciais(p.aluno?.nome))}</span>
        <span class="linha-lista__texto"><b>${esc(p.aluno?.nome)}</b><span>${esc(formatarDataLonga(p.criadoEm))}</span></span>
        ${etiquetaPedido(p)}
      </a>`).join('')
    : '<p class="ajuda">Ainda ninguém pediu este objeto.</p>';

  if (devolucao) {
    $('devolucao').innerHTML = `
      <div><dt class="rotulo-pequeno">Entregue a</dt><dd>${esc(devolucao.entregueA?.nome)}<span>${esc(devolucao.entregueA?.email ?? '')}</span></dd></div>
      <div><dt class="rotulo-pequeno">Data</dt><dd>${esc(formatarDataLonga(devolucao.devolvidoEm))}<span>Confirmado por ${esc(devolucao.confirmadoPor)}</span></dd></div>`;
    $('bloco-devolucao').hidden = false;
  }

  $('conteudo').hidden = false;

  // Só interessa enquanto o objeto pode ser devolvido (na receção ou por receber).
  if (item.estado === 'por_reclamar' || item.estado === 'por_receber') mostrarProcuras(item);
}

async function mostrarProcuras(item) {
  let resultado;
  try {
    resultado = await adminService.procurasParecidas(item.id);
  } catch {
    return; // sem IA ou erro: a secção fica escondida
  }
  const { estadoIa, procuras } = resultado;
  procurasDoObjeto = procuras;

  $('procuras').innerHTML = procuras.length
    ? procuras.map((p) => {
      const assunto = `Perdidos & Achados IADE: «${item.titulo}» (${item.referencia})`;
      const corpo = `Olá ${p.aluno.nome},\n\nRegistaste a procura «${p.titulo}» (${p.referencia}). Chegou à receção um objeto parecido: «${item.titulo}», referência ${item.referencia}.\n\nSe for teu, pede-o no site respondendo à pergunta secreta.\n\nReceção IADE`;
      const mailto = `mailto:${encodeURIComponent(p.aluno.email)}?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(corpo)}`;
      return `
      <div class="linha-lista procura-parecida">
        <span class="avatar">${esc(iniciais(p.aluno.nome))}</span>
        <span class="linha-lista__texto">
          ${etiquetaSemelhanca(p.semelhanca)}
          <b>${esc(p.titulo)}</b>
          <span>${esc([p.referencia, p.local, formatarData(p.dataPerdido)].filter(Boolean).join(' · '))}</span>
          ${p.descricao ? `<span class="procura-parecida__descricao">${esc(p.descricao)}</span>` : ''}
          <span>${esc(p.aluno.nome)} · ${esc(p.aluno.email)}</span>
        </span>
        <span class="procura-parecida__acoes">
          <a class="botao botao--contorno botao--pequeno" href="${mailto}">Avisar por email</a>
          ${item.estado === 'por_reclamar' ? `<button type="button" class="botao botao--contorno botao--pequeno" data-entregar="${p.aluno.id}">Entregar a este aluno</button>` : ''}
        </span>
      </div>`;
    }).join('')
    : `<p class="ajuda">${estadoIa === 'analisado'
      ? 'A IA não encontrou nenhuma procura parecida com este objeto.'
      : 'A IA ainda está a comparar este objeto com as procuras dos alunos.'}</p>`;
  $('bloco-procuras').hidden = false;
}

// Arquivar tira o objeto da lista pública e liberta a prateleira. Não se desfaz pelo site,
// por isso pede confirmação (e avisa se há pedidos de alunos em aberto).
async function arquivar(item, pedidos) {
  const abertos = pedidos.filter((p) => p.estado === 'pendente' || p.estado === 'aprovada').length;
  const aviso = abertos
    ? `\n\nAtenção: há ${abertos === 1 ? '1 pedido de aluno' : `${abertos} pedidos de alunos`} em aberto para este objeto.`
    : '';
  if (!window.confirm(`Arquivar «${item.titulo}» (${item.referencia})?\n\nO objeto deixa de aparecer aos alunos e a prateleira fica livre. Não é possível desfazer pelo site.${aviso}`)) return;

  const botao = $('botao-arquivar');
  botao.disabled = true;
  $('erro-acao').hidden = true;
  try {
    await adminService.arquivarObjeto(item.id);
    window.location.href = `objetos.html?arquivado=${encodeURIComponent(item.referencia)}`;
  } catch (erro) {
    $('erro-acao').textContent = erro.message;
    $('erro-acao').hidden = false;
    botao.disabled = false;
  }
}

// Entrega ao balcão sem código de levantamento: a receção procura o aluno (nome ou email),
// escolhe-o e confirma. Se o aluno tinha uma procura parecida, essa procura fica resolvida.
function ligarEntrega(item, pedidos) {
  let escolhido = null;
  let temporizador = null;
  let ultimaPesquisa = 0;

  const abrir = (aberto) => {
    $('painel-entrega').hidden = !aberto;
    $('botao-entrega').setAttribute('aria-expanded', String(aberto));
    if (aberto) $('pesquisa-aluno').focus();
  };

  const voltarAPesquisa = () => {
    escolhido = null;
    $('entrega-confirmar').hidden = true;
    $('entrega-pesquisa').hidden = false;
    $('erro-entrega').hidden = true;
    $('pesquisa-aluno').focus();
  };

  const escolher = (aluno) => {
    escolhido = aluno;
    const procura = procurasDoObjeto.find((p) => p.aluno.id === aluno.id);
    const aprovadoOutro = pedidos.find((p) => p.estado === 'aprovada' && p.aluno?.id !== aluno.id);
    $('entrega-resumo').innerHTML = `
      Entregar «${esc(item.titulo)}» (${esc(item.referencia)}) a <b>${esc(aluno.nome)}</b> · ${esc(aluno.email)}.
      ${procura ? `<br>A procura ${esc(procura.referencia)} «${esc(procura.titulo)}» deste aluno fica resolvida.` : ''}
      ${aprovadoOutro ? `<br><b>Atenção:</b> o pedido de ${esc(aprovadoOutro.aluno?.nome)} estava aprovado; o código de levantamento deixa de funcionar.` : ''}
      <br>Confirma a identidade com o cartão de estudante.`;
    $('entrega-pesquisa').hidden = true;
    $('entrega-confirmar').hidden = false;
    $('erro-entrega').hidden = true;
    $('botao-confirmar-entrega').focus();
  };

  const pesquisar = async () => {
    const texto = $('pesquisa-aluno').value.trim();
    const minha = ++ultimaPesquisa;
    if (texto.length < 2) {
      $('alunos-encontrados').innerHTML = '';
      $('entrega-ajuda').textContent = 'Escreve pelo menos 2 letras do nome ou do email.';
      return;
    }
    $('entrega-ajuda').textContent = 'A procurar…';
    try {
      const alunos = await adminService.pesquisarAlunos(texto);
      if (minha !== ultimaPesquisa) return; // chegou uma pesquisa mais recente
      $('entrega-ajuda').textContent = alunos.length === 0
        ? 'Nenhum aluno com esse nome ou email.'
        : alunos.length === 8
          ? 'A mostrar os primeiros 8. Escreve mais do nome ou o email para afinar.'
          : `${alunos.length} ${alunos.length === 1 ? 'aluno encontrado' : 'alunos encontrados'}.`;
      $('alunos-encontrados').innerHTML = alunos.map((a) => `
        <button type="button" class="linha-lista entrega__aluno" data-aluno="${a.id}">
          <span class="avatar">${esc(iniciais(a.nome))}</span>
          <span class="linha-lista__texto"><b>${esc(a.nome)}</b><span>${esc(a.email)}</span></span>
          <span class="entrega__escolher">Escolher</span>
        </button>`).join('');
      $('alunos-encontrados').querySelectorAll('[data-aluno]').forEach((b) => {
        b.addEventListener('click', () => escolher(alunos.find((a) => a.id === Number(b.dataset.aluno))));
      });
    } catch (erro) {
      if (minha === ultimaPesquisa) $('entrega-ajuda').textContent = erro.message;
    }
  };

  $('botao-entrega').addEventListener('click', () => abrir($('painel-entrega').hidden));
  $('pesquisa-aluno').addEventListener('input', () => {
    clearTimeout(temporizador);
    temporizador = setTimeout(pesquisar, 250);
  });
  $('botao-trocar-aluno').addEventListener('click', voltarAPesquisa);

  // Atalho a partir de «Procuras parecidas»: abre já com esse aluno escolhido.
  $('procuras').addEventListener('click', (e) => {
    const botao = e.target.closest('[data-entregar]');
    if (!botao) return;
    const procura = procurasDoObjeto.find((p) => p.aluno.id === Number(botao.dataset.entregar));
    if (!procura) return;
    abrir(true);
    escolher(procura.aluno);
    $('painel-entrega').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  $('botao-confirmar-entrega').addEventListener('click', async () => {
    if (!escolhido) return;
    const procura = procurasDoObjeto.find((p) => p.aluno.id === escolhido.id);
    const botao = $('botao-confirmar-entrega');
    botao.disabled = true;
    $('erro-entrega').hidden = true;
    try {
      await adminService.registarEntrega(item.id, {
        alunoId: escolhido.id,
        perdidoId: procura?.id,
        matchId: procura?.matchId,
      });
      window.location.href = `objeto.html?id=${encodeURIComponent(item.id)}&aviso=entregue`;
    } catch (erro) {
      $('erro-entrega').textContent = erro.message;
      $('erro-entrega').hidden = false;
      botao.disabled = false;
    }
  });
}
