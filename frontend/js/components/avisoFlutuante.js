// Aviso flutuante («toast»): confirma uma ação sem obrigar a procurar a mensagem na página.
// Aparece no canto, desaparece sozinho e pode ser fechado. O leitor de ecrã anuncia-o.

const ICONES = {
  ok: '<path d="M5 12.5l4.5 4.5L19 7.5"></path>',
  erro: '<path d="M12 7v6M12 16.5v.5"></path><circle cx="12" cy="12" r="9"></circle>',
};

function zona() {
  let el = document.getElementById('avisos-flutuantes');
  if (!el) {
    el = document.createElement('div');
    el.id = 'avisos-flutuantes';
    el.className = 'avisos-flutuantes';
    document.body.append(el);
  }
  return el;
}

// `acao` (opcional): { texto, aoClicar } acrescenta um botão (ex.: «Ver») que fecha o aviso.
export function mostrarAviso(texto, { tipo = 'ok', duracao, icone, acao } = {}) {
  const aviso = document.createElement('div');
  aviso.className = `aviso-flutuante aviso-flutuante--${tipo}`;
  // Um erro é anunciado logo; uma confirmação espera que o leitor termine o que está a ler.
  aviso.setAttribute('role', tipo === 'erro' ? 'alert' : 'status');
  aviso.innerHTML = `
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"
         stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icone ?? ICONES[tipo] ?? ICONES.ok}</svg>
    <span class="aviso-flutuante__texto"></span>
    ${acao ? '<button type="button" class="aviso-flutuante__acao"></button>' : ''}
    <button type="button" class="aviso-flutuante__fechar" aria-label="Fechar aviso">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"></path></svg>
    </button>`;
  aviso.querySelector('.aviso-flutuante__texto').textContent = texto;

  const fechar = () => {
    aviso.classList.add('aviso-flutuante--a-sair');
    setTimeout(() => aviso.remove(), 200);
  };
  aviso.querySelector('.aviso-flutuante__fechar').addEventListener('click', fechar);
  if (acao) {
    const botao = aviso.querySelector('.aviso-flutuante__acao');
    botao.textContent = acao.texto;
    botao.addEventListener('click', () => { fechar(); acao.aoClicar(); });
  }

  // Não desaparece enquanto o rato ou o foco estiverem em cima dele.
  let temporizador;
  const agendar = () => { temporizador = setTimeout(fechar, duracao ?? (tipo === 'erro' ? 7000 : 4500)); };
  aviso.addEventListener('mouseenter', () => clearTimeout(temporizador));
  aviso.addEventListener('focusin', () => clearTimeout(temporizador));
  aviso.addEventListener('mouseleave', agendar);

  zona().append(aviso);
  agendar();
}
