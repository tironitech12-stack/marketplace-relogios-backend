import { makeSlug } from './slug';

describe('makeSlug', () => {
  it('normaliza acentos, símbolos e caixa e adiciona o sufixo', () => {
    expect(makeSlug('Relógio Clássico Ônix & Co.', 'ab12')).toBe(
      'relogio-classico-onix-co-ab12',
    );
  });
  it('não gera hífens duplicados nem nas pontas', () => {
    expect(makeSlug('  --Mergulho  300m--  ', 'x9')).toBe('mergulho-300m-x9');
  });
  it('usa só o sufixo quando o título não tem letras ou números', () => {
    expect(makeSlug('!!!', 'zz99')).toBe('anuncio-zz99');
  });
});
