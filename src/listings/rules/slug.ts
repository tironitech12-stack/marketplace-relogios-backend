/** Slug estável: título sem acentos/símbolos + sufixo curto para evitar colisão. */
export function makeSlug(title: string, suffix: string): string {
  const base = title
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${base || 'anuncio'}-${suffix}`;
}
