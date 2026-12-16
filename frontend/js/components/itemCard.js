import { url } from '../utilities/caminhos.js';
import { esc, formatarData, fotoVazia } from '../utilities/tools.js';
import { etiquetaSemelhanca } from '../utilities/semelhanca.js';

export function cartaoItem(item) {
  const foto = item.fotos[0];

  return `
    <a href="${url('aluno/detalhe.html')}?id=${item.id}" class="cartao">
      <div class="cartao__foto">
        ${foto ? `<img src="${esc(foto)}" alt="" loading="lazy">` : fotoVazia(item.categoria)}
        <span class="cartao__categoria">${esc(item.categoria)}</span>
      </div>

      <div class="cartao__corpo">
        ${etiquetaSemelhanca(item.semelhanca)}
        <h2 class="cartao__titulo">${esc(item.titulo)}</h2>
        ${item.descricao ? `<p class="cartao__descricao">${esc(item.descricao)}</p>` : ''}
        <p class="cartao__local">${esc(item.local)}</p>
        <div class="cartao__rodape">
          <span class="cartao__data">${formatarData(item.dataEncontrado)}</span>
          <span class="cartao__ver">Ver detalhes →</span>
        </div>
      </div>
    </a>`;
}
