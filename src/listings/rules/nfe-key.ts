/** Valida chave de acesso de NF-e/NFC-e: 44 dígitos e dígito verificador (módulo 11). */
export function isValidNfeKey(raw: string): boolean {
  const key = (raw ?? '').replace(/[\s.\-]/g, '');
  if (!/^\d{44}$/.test(key)) return false;
  let sum = 0;
  let weight = 2;
  for (let i = 42; i >= 0; i--) {
    sum += Number(key[i]) * weight;
    weight = weight === 9 ? 2 : weight + 1;
  }
  const rest = sum % 11;
  const dv = rest < 2 ? 0 : 11 - rest;
  return dv === Number(key[43]);
}

export function normalizeNfeKey(raw: string): string {
  return raw.replace(/[\s.\-]/g, '');
}
