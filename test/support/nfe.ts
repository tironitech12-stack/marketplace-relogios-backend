/** Gera uma chave de NF-e de 44 dígitos com dígito verificador correto (para testes). */
export function validNfeKey(
  base43 = '3524121234567800019055001000000123100000012',
) {
  let sum = 0;
  let w = 2;
  for (let i = 42; i >= 0; i--) {
    sum += Number(base43[i]) * w;
    w = w === 9 ? 2 : w + 1;
  }
  const r = sum % 11;
  return base43 + String(r < 2 ? 0 : 11 - r);
}
