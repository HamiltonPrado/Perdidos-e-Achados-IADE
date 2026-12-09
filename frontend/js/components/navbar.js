import { url, caminhoAtual } from '../utilities/caminhos.js';
import { getUser, isLoggedIn, isAdmin } from '../utilities/auth.js';
import { esc, iniciais, prepararSaltarConteudo, ligarErrosAosCampos } from '../utilities/tools.js';
import { logoHtml } from './logo.js';
import { itemsService } from '../services/itemsService.js';
import { botaoNotificacoesHtml, montarNotificacoes } from './notificacoes.js';


// As duas ações principais lado a lado: «Perdi um objeto» e «Encontrei um objeto».
const LINKS = [
    ['inicio', url('index.html'), 'Explorar'],
    ['procurar', url('aluno/procurar.html'), 'Perdi um objeto'],
    ['publicar', url('aluno/publicar.html'), 'Encontrei um objeto'],
    ['meus-anuncios', url('aluno/meus-anuncios.html'), 'Meus anúncios'],
];

const ICONE_MENU = 'M4 7h16M4 12h16M4 17h16';
const ICONE_FECHAR = 'M6 6l12 12M18 6L6 18';

export function montarNavBar(pagina) {
    const user = getUser();

    const links = LINKS.map(([nome, ficheiro, texto]) => {
        const ativo = nome === pagina;
        const bolinha = nome === 'meus-anuncios' ? '<span class="navbar__bolinha" id="navbar-bolinha" hidden></span>' : '';
        return `<a href="${ficheiro}" class="navbar__link${ativo ? ' ativo' : ''}"${ativo ? ' aria-current="page"' : ''}>${texto}${bolinha}</a>`;
    }).join('');

    const avatar = user && user.foto ? `<img src="${esc(user.foto)}" alt="">` : esc(iniciais(user && user.nome));

    const zonaSessao = isLoggedIn() ?
        `${isAdmin() ? `<a href="${url('admin/index.html')}" class="navbar__link">Área da receção</a>` : ''}
       <a href="${url('aluno/perfil.html')}" class="navbar__link navbar__perfil${pagina === 'perfil' ? ' ativo' : ''}">Perfil</a>
       <a href="${url('aluno/perfil.html')}" class="navbar__avatar" aria-label="O meu perfil">${avatar}</a>`
    : `<a href="${url('aluno/entrar.html')}?voltar=${encodeURIComponent(caminhoAtual())}" class="navbar__entrar">Entrar</a>`;

  document.getElementById('navbar').innerHTML = `
    <div class="contentor navbar__barra">
      <a href="${url('index.html')}" class="navbar__marca" aria-label="Perdidos e Achados, página inicial">${logoHtml()}</a>
      ${isLoggedIn() ? botaoNotificacoesHtml() : ''}

      <button type="button" class="navbar__menu-botao" id="navbar-menu-botao"
              aria-label="Abrir menu" aria-expanded="false" aria-controls="navbar-menu">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <path id="navbar-menu-icone" d="${ICONE_MENU}"></path>
        </svg>
      </button>

      <nav class="navbar__nav" id="navbar-menu" aria-label="Principal">
        ${links}
        ${zonaSessao}
      </nav>
    </div>`;

  prepararSaltarConteudo();
  ligarErrosAosCampos();

  const botaoMenu = document.getElementById('navbar-menu-botao');
  const menu = document.getElementById('navbar-menu');
  const definirMenu = (aberto) => {
    menu.classList.toggle('navbar__nav--aberto', aberto);
    botaoMenu.setAttribute('aria-expanded', String(aberto));
    botaoMenu.setAttribute('aria-label', aberto ? 'Fechar menu' : 'Abrir menu');
    document.getElementById('navbar-menu-icone').setAttribute('d', aberto ? ICONE_FECHAR : ICONE_MENU);
  };

  botaoMenu.addEventListener('click', () => definirMenu(!menu.classList.contains('navbar__nav--aberto')));

  // Esc fecha o menu do telemóvel e devolve o foco ao botão que o abriu.
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !menu.classList.contains('navbar__nav--aberto')) return;
    definirMenu(false);
    botaoMenu.focus();
  });

  if (isLoggedIn()) {
    mostrarPorEntregar();
    montarNotificacoes();
  }
}

async function mostrarPorEntregar() {
  try {
    const meus = await itemsService.getMine();
    const n = meus.filter((i) => i.estado === 'por_receber').length;
    const bolinha = document.getElementById('navbar-bolinha');
    if (!bolinha || n === 0) return;
    bolinha.textContent = n;
    bolinha.setAttribute('aria-label', `${n} ${n === 1 ? 'objeto' : 'objetos'} por entregar na receção`);
    bolinha.title = 'Por entregar na receção';
    bolinha.hidden = false;
  } catch {
  }
}