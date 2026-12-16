import { requerAdmin } from '../utilities/auth.js';
import { montarAdminHeader } from '../components/adminHeader.js';
import { montarFooter } from '../components/footer.js';
import { adminService } from '../services/adminService.js';
import { categoriasService } from '../services/categoriasService.js';
import { locaisService } from '../services/locaisService.js';
import { esc, seletorDeFotos, dataParaApi, lerParametro } from '../utilities/tools.js';
import { PRATELEIRAS } from '../utilities/stock.js';

const $ = (id) => document.getElementById(id);

// publicar.html?id=… abre o mesmo formulário em modo de edição (botão «Editar» no objeto).
const idEdicao = lerParametro('id');

if (requerAdmin()) {
  montarAdminHeader(idEdicao ? 'objetos' : 'publicar');
  montarFooter();
  await iniciar();
}

async function iniciar() {
  const [categorias, locais, pontos] = await Promise.all([
    categoriasService.getAll(),
    locaisService.getAll(),
    adminService.listarPontosRecolha(),
  ]);
  const opcoes = (lista) => lista.map((x) => `<option value="${esc(x.id)}">${esc(x.nome)}</option>`).join('');
  $('categoria').insertAdjacentHTML('beforeend', opcoes(categorias));
  $('local').insertAdjacentHTML('beforeend', opcoes(locais));
  $('ponto').innerHTML = opcoes(pontos);

  const item = idEdicao ? await prepararEdicao() : null;
  if (idEdicao && !item) return;
  await preencherPrateleiras(item?.localizacaoStock);
  if (item) $('stock').value = item.localizacaoStock || '';

  const fotos = seletorDeFotos($('fotos'), $('miniaturas-fotos'), 5);
  $('fotos').addEventListener('change', () => { $('erro-fotos').hidden = true; });

  $('form-publicar').addEventListener('submit', async (e) => {
    e.preventDefault();
    const erros = {
      titulo: !$('titulo').value.trim(),
      categoria: !$('categoria').value,
      descricao: !$('descricao').value.trim(),
      local: !$('local').value,
      pergunta: !$('pergunta').value.trim(),
      resposta: !$('resposta').value.trim(),
      stock: !$('stock').value,
    };
    Object.entries(erros).forEach(([campo, temErro]) => { $(`erro-${campo}`).hidden = !temErro; });
    // Na edição as fotos não mudam aqui (o formulário só trata dos dados).
    const semFoto = !item && fotos.ficheiros.length === 0;
    $('erro-fotos').hidden = !semFoto;

    const primeiro = semFoto ? 'fotos' : Object.keys(erros).find((c) => erros[c]);
    if (primeiro) {
      $(primeiro === 'fotos' ? 'miniaturas-fotos' : primeiro).scrollIntoView({ behavior: 'smooth', block: 'center' });
      if (primeiro !== 'fotos') $(primeiro).focus();
      return;
    }

    $('botao-publicar').disabled = true;
    $('erro-geral').hidden = true;
    if (item) {
      await guardarEdicao(item);
      return;
    }
    try {
      const novo = await adminService.publicarObjeto({
        titulo: $('titulo').value.trim(),
        descricao: $('descricao').value.trim(),
        categoriaId: $('categoria').value,
        localId: $('local').value,
        dataEncontrado: dataParaApi($('data').value),
        pontoRecolhaId: $('ponto').value,
        localizacaoStock: $('stock').value,
        entreguePor: $('entregue').value.trim(),
        pergunta: $('pergunta').value.trim(),
        respostaEsperada: $('resposta').value.trim(),
        fotos: fotos.ficheiros,
      });
      window.location.href = `objetos.html?separador=rececao&publicado=${encodeURIComponent(novo.referencia)}`;
    } catch (erro) {
      $('erro-geral').textContent = erro.message;
      $('erro-geral').hidden = false;
      $('botao-publicar').disabled = false;
    }
  });

  $('botao-publicar').disabled = false;
}

// Carrega o objeto e muda os textos da página para «Editar». Só objetos já na receção:
// os que estão por receber completam-se em «Confirmar entrada».
async function prepararEdicao() {
  const item = await adminService.getObjeto(idEdicao);
  if (!item || item.estado !== 'por_reclamar') {
    $('form-publicar').hidden = true;
    $('erro-pagina').textContent = item
      ? 'Só é possível editar objetos que estão na receção.'
      : 'Não encontrámos este objeto.';
    $('erro-pagina').hidden = false;
    return null;
  }

  const voltar = `objeto.html?id=${encodeURIComponent(item.id)}`;
  document.title = `Editar ${item.titulo} · Receção · Perdidos & Achados`;
  $('voltar').href = voltar;
  $('voltar').textContent = '← Voltar ao objeto';
  $('cancelar').href = voltar;
  $('sobretitulo').textContent = `Editar · ${item.referencia}`;
  $('titulo-pagina').textContent = item.titulo;
  $('bloco-fotos').hidden = true;
  $('grupo-observacoes').hidden = false;
  $('botao-publicar').textContent = 'Guardar alterações';

  $('titulo').value = item.titulo;
  $('categoria').value = item.categoriaId;
  $('descricao').value = item.descricao;
  $('local').value = item.localId;
  // A API devolve "AAAA-MM-DD HH:MM:SS"; o campo datetime-local quer "AAAA-MM-DDTHH:MM".
  if (item.dataEncontrado) $('data').value = String(item.dataEncontrado).replace(' ', 'T').slice(0, 16);
  $('ponto').value = item.pontoRecolhaId;
  $('pergunta').value = item.pergunta;
  $('resposta').value = item.respostaEsperada;
  $('observacoes').value = item.observacoes || '';
  $('entregue').value = item.entreguePor || '';
  $('pergunta').dataset.original = item.pergunta;
  $('resposta').dataset.original = item.respostaEsperada;
  return item;
}

async function guardarEdicao(item) {
  // Mudar a pergunta ou a resposta anula as aprovações e os códigos de levantamento já dados.
  const verificacaoMudou = $('pergunta').value.trim() !== $('pergunta').dataset.original
    || $('resposta').value.trim() !== $('resposta').dataset.original;
  if (verificacaoMudou && !window.confirm('Mudaste a pergunta secreta ou a resposta. Os pedidos já aprovados para este objeto voltam a ficar por validar e os códigos de levantamento deixam de funcionar. Continuar?')) {
    $('botao-publicar').disabled = false;
    return;
  }

  try {
    const r = await adminService.atualizarObjeto(item.id, {
      titulo: $('titulo').value.trim(),
      descricao: $('descricao').value.trim(),
      categoriaId: $('categoria').value,
      localId: $('local').value,
      dataEncontrado: dataParaApi($('data').value),
      pontoRecolhaId: $('ponto').value,
      localizacaoStock: $('stock').value,
      pergunta: $('pergunta').value.trim(),
      respostaEsperada: $('resposta').value.trim(),
      observacoes: $('observacoes').value.trim(),
      entreguePor: $('entregue').value.trim(),
    });
    const aviso = r.alterado ? 'editado' : 'sem-alteracoes';
    window.location.href = `objeto.html?id=${encodeURIComponent(item.id)}&aviso=${aviso}`;
  } catch (erro) {
    $('erro-geral').textContent = erro.message;
    $('erro-geral').hidden = false;
    $('botao-publicar').disabled = false;
  }
}

// `atual`: na edição, a prateleira do próprio objeto também conta como escolha possível.
async function preencherPrateleiras(atual) {
  const livres = await adminService.prateleirasLivres();
  const quantasLivres = livres.length;
  if (atual && !livres.includes(atual)) livres.unshift(atual);
  $('stock').innerHTML = livres.length
    ? `<option value="">Escolher prateleira…</option>${livres.map((p) => `<option>${p}</option>`).join('')}`
    : '<option value="">Não há prateleiras livres</option>';
  $('stock').disabled = livres.length === 0;
  $('ajuda-stock').textContent = `${quantasLivres} de ${PRATELEIRAS.length} prateleiras livres.`;
}
