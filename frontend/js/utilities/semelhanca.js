import { esc } from './tools.js';

// Traduz a nota da IA (0 a 1; só chegam sugestões a partir de 0,65) numa palavra que o aluno
// percebe. É uma orientação, não uma certeza: nos testes, as notas acima de 0,80 foram sempre o
// objeto certo, mas entre 0,65 e 0,80 aparecem certos e errados misturados (ex.: para «Dossier
// azul», o dossier certo teve 0,76 e «Casaco de ganga», só pela cor, 0,76 também).
export function nivelSemelhanca(nota) {
  if (!Number.isFinite(nota)) return null;
  if (nota >= 0.8) return { texto: 'Muito parecido', classe: 'forte' };
  if (nota >= 0.72) return { texto: 'Parecido', classe: 'medio' };
  return { texto: 'Pode ser', classe: 'fraco' };
}

export function etiquetaSemelhanca(nota) {
  const nivel = nivelSemelhanca(nota);
  return nivel
    ? `<span class="semelhanca semelhanca--${nivel.classe}">${esc(nivel.texto)}</span>`
    : '';
}
