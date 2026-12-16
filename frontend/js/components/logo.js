// O ponto do pin é um furo (máscara), não uma bolinha pintada: vê-se o fundo, seja escuro ou claro.
// Cada logo na página tem a sua máscara, para os ids não se repetirem.
let logos = 0;

export function logoHtml() {
  const furo = `logo-furo-${++logos}`;
  return `
    <span class="logo">
      <svg class="logo__icone" viewBox="0 0 48 48" aria-hidden="true">
        <circle cx="20" cy="20" r="12"></circle>
        <path d="m29 29 11 11"></path>
        <mask id="${furo}">
          <rect width="48" height="48" fill="white" stroke="none"></rect>
          <circle cx="20" cy="18.5" r="1.8" fill="black" stroke="none"></circle>
        </mask>
        <path class="logo__pin" mask="url(#${furo})" d="M20 13a5.5 5.5 0 0 0-5.5 5.5C14.5 24 20 28 20 28s5.5-4 5.5-9.5A5.5 5.5 0 0 0 20 13Z"></path>
      </svg>
      <span class="logo__texto"><b>Perdidos</b><em>&amp; Achados</em></span>
    </span>`;
}
