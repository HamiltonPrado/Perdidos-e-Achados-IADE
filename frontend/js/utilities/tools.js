const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

function hora(data) {
  return `${String(data.getHours()).padStart(2, '0')}:${String(data.getMinutes()).padStart(2, '0')}`;
}

// A API devolve datas como "AAAA-MM-DD HH:MM:SS" (hora de Lisboa) ou só "AAAA-MM-DD".
// O espaço passa a "T" para todos os browsers lerem como hora local (o Safari antigo recusa o espaço),
// e um dia sem hora lê-se como dia local (new Date('2026-12-10') seria meia-noite UTC, que noutro
// fuso horário pode cair no dia anterior). Uma data só com dia não tem hora: não se mostra «00:00».
// Exatamente 00:00:00 também conta como «sem hora»: é assim que ficaram os objetos registados antes de
// a base de dados guardar a hora (migração 2026-12-16_data_com_hora.sql).
// Também aceita um Date ou um número (milissegundos), que algumas páginas já passam convertidos.
const SO_DIA = /^(\d{4}-\d{2}-\d{2})(?:[ T]00:00(?::00)?)?$/;

function lerData(texto) {
  if (texto instanceof Date || typeof texto === 'number') return { data: new Date(texto), temHora: true };
  const valor = String(texto ?? '');
  const soDia = valor.match(SO_DIA);
  if (soDia) return { data: new Date(`${soDia[1]}T00:00`), temHora: false };
  return { data: new Date(valor.replace(' ', 'T')), temHora: true };
}

export function formatarData(textoISO) {
  const { data, temHora } = lerData(textoISO);
  const hoje = new Date();
  const ontem = new Date();
  ontem.setDate(hoje.getDate() - 1);
  const comHora = (dia) => (temHora ? `${dia}, ${hora(data)}` : dia);

  if (data.toDateString() === hoje.toDateString()) return comHora('Hoje');
  if (data.toDateString() === ontem.toDateString()) return comHora('Ontem');
  return `${data.getDate()} ${MESES[data.getMonth()]}`;
}

export function formatarDataLonga(textoISO) {
  const { data, temHora } = lerData(textoISO);
  const dia = `${data.getDate()} ${MESES[data.getMonth()]} ${data.getFullYear()}`;
  return temHora ? `${dia}, ${hora(data)}` : dia;
}

export function iniciais(nome = '') {
  const partes = nome.trim().split(/\s+/);
  const primeira = partes[0]?.charAt(0) ?? '';
  const ultima = partes.length > 1 ? partes[partes.length - 1].charAt(0) : '';
  return (primeira + ultima).toUpperCase() || '?';
}

export function nomeCurto(nome = '') {
  const partes = nome.trim().split(/\s+/);
  return partes.length > 1 ? `${partes[0]} ${partes[partes.length - 1].charAt(0)}.` : partes[0];
}

export function esc(texto) {
  return String(texto ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[c]);
}

// Link «Saltar para o conteúdo» (primeiro Tab da página): passa o menu e vai direto ao <main>.
export function prepararSaltarConteudo() {
  const main = document.querySelector('main');
  if (!main || document.querySelector('.saltar')) return;
  // Nome próprio: várias páginas já usam id="conteudo" dentro do <main>.
  if (!main.id) main.id = 'conteudo-principal';
  main.tabIndex = -1;
  const link = document.createElement('a');
  link.className = 'saltar';
  link.href = `#${main.id}`;
  link.textContent = 'Saltar para o conteúdo';
  document.body.prepend(link);
}

// Esqueletos: a forma do conteúdo enquanto carrega (evita que a página salte quando chega).
export function esqueletoCartoes(quantos = 6) {
  const cartao = `
    <div class="cartao cartao--esqueleto" aria-hidden="true">
      <div class="cartao__foto esqueleto"></div>
      <div class="cartao__corpo">
        <span class="esqueleto esqueleto--texto esqueleto--titulo"></span>
        <span class="esqueleto esqueleto--texto esqueleto--curto"></span>
        <span class="esqueleto esqueleto--texto esqueleto--mini"></span>
      </div>
    </div>`;
  return `<span class="so-leitor" role="status">A carregar…</span>${cartao.repeat(quantos)}`;
}

export function esqueletoLinhas(quantos = 3) {
  const linha = `
    <div class="esqueleto-linha" aria-hidden="true">
      <span class="esqueleto esqueleto--foto"></span>
      <span class="esqueleto-linha__texto">
        <span class="esqueleto esqueleto--texto esqueleto--mini"></span>
        <span class="esqueleto esqueleto--texto esqueleto--titulo"></span>
        <span class="esqueleto esqueleto--texto esqueleto--curto"></span>
      </span>
    </div>`;
  return `<div class="esqueleto-lista"><span class="so-leitor" role="status">A carregar…</span>${linha.repeat(quantos)}</div>`;
}

// Campo a que pertence uma mensagem de erro: o do mesmo .grupo ou, nas fotos, o da zona
// de upload que vem antes da mensagem.
function campoDoErro(erro) {
  const grupo = erro.closest('.grupo');
  if (grupo) return grupo.querySelector('input:not([type=hidden]), select, textarea');
  for (let antes = erro.previousElementSibling; antes; antes = antes.previousElementSibling) {
    const campo = antes.matches('input, select, textarea') ? antes : antes.querySelector('input, select, textarea');
    if (campo) return campo;
  }
  return null;
}

function sincronizarErro(erro) {
  const campo = campoDoErro(erro);
  if (!campo) return;
  const ids = new Set((campo.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean));
  if (erro.hidden) ids.delete(erro.id); else ids.add(erro.id);
  if (ids.size) campo.setAttribute('aria-describedby', [...ids].join(' '));
  else campo.removeAttribute('aria-describedby');

  // Inválido enquanto houver alguma mensagem de erro visível ligada ao campo.
  const invalido = [...ids].some((id) => {
    const el = document.getElementById(id);
    return el && el.classList.contains('erro') && !el.hidden;
  });
  if (invalido) campo.setAttribute('aria-invalid', 'true');
  else campo.removeAttribute('aria-invalid');
}

// Liga cada mensagem de erro (.erro) ao seu campo enquanto está visível: o leitor de ecrã
// lê o erro ao chegar ao campo (aria-describedby) e anuncia-o como inválido (aria-invalid).
// O erro geral do formulário (role="alert") já é anunciado sozinho e fica de fora.
export function ligarErrosAosCampos() {
  if (window.__errosLigados) return;
  window.__errosLigados = true;
  const ehErroDeCampo = (el) => el.matches?.('.erro[id]:not([role="alert"])');
  document.querySelectorAll('.erro[id]:not([role="alert"])').forEach(sincronizarErro);
  new MutationObserver((mudancas) => {
    mudancas.forEach((m) => { if (ehErroDeCampo(m.target)) sincronizarErro(m.target); });
  }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['hidden'] });
}

export function lerParametro(nome) {
  return new URLSearchParams(window.location.search).get(nome);
}

// Ícone (traço, 24×24) de cada categoria, para objetos sem foto.
const ICONES_CATEGORIA = {
  carteira: '<rect x="3" y="6" width="18" height="13" rx="2"></rect><path d="M3 10h18M15.5 14.5h2.5"></path>',
  chaves: '<circle cx="8" cy="15.5" r="4"></circle><path d="M11 12.5l8.5-8.5M16 7l2.5 2.5M13.5 9.5L16 12"></path>',
  documentos: '<path d="M6.5 3h8l4 4v14h-12z"></path><path d="M14.5 3v4h4M9.5 12h6M9.5 16h6"></path>',
  'eletrónicos': '<rect x="7" y="3" width="10" height="18" rx="2"></rect><path d="M11 18h2"></path>',
  'material escolar': '<path d="M4 20l1.2-5L16 4.2 19.8 8 9 18.8z"></path><path d="M14 6.2L17.8 10"></path>',
  mochila: '<path d="M5.5 11a6.5 6.5 0 0 1 13 0v10h-13z"></path><path d="M9.5 4.8V3h5v1.8M8.5 21v-4.5a1 1 0 0 1 1-1h5a1 1 0 0 1 1 1V21M5.5 13h2M16.5 13h2"></path>',
  roupa: '<path d="M8.5 4L3 7l2 4.2 3-1.2V20h8V10l3 1.2L21 7l-5.5-3a3.5 3.5 0 0 1-7 0z"></path>',
  outro: '<path d="M3 7.8L12 3l9 4.8v8.4L12 21l-9-4.8z"></path><path d="M3 7.8l9 4.8 9-4.8M12 12.6V21"></path>',
};

// Objeto sem foto. Com a categoria, mostra o ícone dela (ex.: uma chave); sem ela, um X neutro.
export function fotoVazia(categoria) {
  const icone = ICONES_CATEGORIA[String(categoria ?? '').trim().toLowerCase()];
  if (icone) {
    return `<span class="foto-vazia foto-vazia--categoria" aria-hidden="true">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${icone}</svg>
  </span>`;
  }
  return `<svg class="foto-vazia" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
    <line x1="0" y1="0" x2="100" y2="100" vector-effect="non-scaling-stroke"></line>
    <line x1="100" y1="0" x2="0" y2="100" vector-effect="non-scaling-stroke"></line>
  </svg>`;
}

export const ICONE_FECHAR = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"></path></svg>`;

export function lerImagem(ficheiro, tamanhoMax = 900) {
  return new Promise((resolve, reject) => {
    const leitor = new FileReader();
    leitor.onerror = () => reject(new Error('Não foi possível ler a imagem.'));
    leitor.onload = () => {
      const img = new Image();
      img.onerror = () => resolve(leitor.result);
      img.onload = () => {
        const escala = Math.min(1, tamanhoMax / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * escala);
        canvas.height = Math.round(img.height * escala);
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.8));
      };
      img.src = leitor.result;
    };
    leitor.readAsDataURL(ficheiro);
  });
}

// Recebe o valor de um <input type="datetime-local"> ("AAAA-MM-DDTHH:MM") e envia-o tal como está:
// o backend guarda o dia e a hora. Sem valor, usa o momento atual na hora local.
export function dataParaApi(valor = '') {
  if (valor) return valor.slice(0, 16);
  const agora = new Date();
  const doisDigitos = (n) => String(n).padStart(2, '0');
  return `${agora.getFullYear()}-${doisDigitos(agora.getMonth() + 1)}-${doisDigitos(agora.getDate())}T${hora(agora)}`;
}

// Converte uma foto escolhida num JPEG de no máximo `lado` px, pronto a enviar à API
// (o backend só aceita JPEG/PNG até 2 MB). Fotos grandes do telemóvel ficam ~200–500 KB.
export function prepararFoto(ficheiro, numero = 1, lado = 1600) {
  return new Promise((resolve, reject) => {
    const falhou = () => reject(new Error(`Não foi possível ler a foto ${numero}. Usa uma imagem JPEG ou PNG.`));
    const endereco = URL.createObjectURL(ficheiro);
    const img = new Image();
    img.onerror = () => { URL.revokeObjectURL(endereco); falhou(); };
    img.onload = () => {
      URL.revokeObjectURL(endereco);
      const escala = Math.min(1, lado / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * escala);
      canvas.height = Math.round(img.height * escala);
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((blob) => (blob ? resolve(blob) : falhou()), 'image/jpeg', 0.85);
    };
    img.src = endereco;
  });
}

export function seletorDeFotos(input, zona, maximo, aoPassar = () => {}) {
  const estado = { ficheiros: [], previews: [] };

  function desenhar() {
    zona.innerHTML = estado.previews.map((src, n) => `
      <div class="miniatura-upload">
        <img src="${src}" alt="Foto ${n + 1}">
        <button type="button" class="miniatura-upload__remover" data-remover="${n}" aria-label="Remover foto ${n + 1}">${ICONE_FECHAR}</button>
      </div>`).join('');
  }

  input.addEventListener('change', async () => {
    const novos = Array.from(input.files);
    const livres = maximo - estado.ficheiros.length;
    if (novos.length > livres) aoPassar();

    for (const ficheiro of novos.slice(0, Math.max(livres, 0))) {
      estado.ficheiros.push(ficheiro);
      estado.previews.push(await lerImagem(ficheiro, 300));
      desenhar();
    }
    input.value = '';
  });

  zona.addEventListener('click', (e) => {
    const botao = e.target.closest('[data-remover]');
    if (!botao) return;
    const n = Number(botao.dataset.remover);
    estado.ficheiros.splice(n, 1);
    estado.previews.splice(n, 1);
    desenhar();
  });

  return {
    get ficheiros() { return estado.ficheiros; },
    limpar() { estado.ficheiros = []; estado.previews = []; desenhar(); },
  };
}
