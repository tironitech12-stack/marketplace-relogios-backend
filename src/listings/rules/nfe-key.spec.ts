import { isValidNfeKey } from './nfe-key';

// Gera chave de 44 dígitos com DV correto a partir de 43 dígitos (módulo 11).
function withDv(base43: string): string {
  let sum = 0;
  let w = 2;
  for (let i = 42; i >= 0; i--) {
    sum += Number(base43[i]) * w;
    w = w === 9 ? 2 : w + 1;
  }
  const r = sum % 11;
  return base43 + String(r < 2 ? 0 : 11 - r);
}

describe('isValidNfeKey', () => {
  const base = '3524121234567800019055001000000123100000012';
  it('aceita chave de 44 dígitos com dígito verificador correto', () => {
    expect(isValidNfeKey(withDv(base))).toBe(true);
  });
  it('rejeita dígito verificador errado', () => {
    const k = withDv(base);
    const wrong = k.slice(0, 43) + String((Number(k[43]) + 1) % 10);
    expect(isValidNfeKey(wrong)).toBe(false);
  });
  it('rejeita tamanho errado e caracteres não numéricos', () => {
    expect(isValidNfeKey(withDv(base).slice(0, 43))).toBe(false);
    expect(isValidNfeKey(withDv(base) + '0')).toBe(false);
    expect(isValidNfeKey('a'.repeat(44))).toBe(false);
  });
  it('ignora espaços e pontos na formatação', () => {
    const k = withDv(base);
    const fmt = k.replace(/(\d{4})/g, '$1 ').trim();
    expect(isValidNfeKey(fmt)).toBe(true);
  });
});
