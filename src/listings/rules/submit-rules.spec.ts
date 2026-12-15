import { checkSubmittable, SubmitInput } from './submit-rules';

const validKey = (() => {
  const base = '3524121234567800019055001000000123100000012';
  let sum = 0;
  let w = 2;
  for (let i = 42; i >= 0; i--) {
    sum += Number(base[i]) * w;
    w = w === 9 ? 2 : w + 1;
  }
  const r = sum % 11;
  return base + String(r < 2 ? 0 : 11 - r);
})();

const ok: SubmitInput = {
  kind: 'WATCH',
  condition: 'USED',
  serialNumber: 'SN-123456',
  invoiceKey: null,
  originalityDeclared: true,
  proofPhotoCount: 3,
  publicPhotoCount: 1,
  sellerContactComplete: true,
};

describe('checkSubmittable', () => {
  it('usado sem nota, com série, declaração e 3 fotos de prova: sem pendências', () => {
    expect(checkSubmittable(ok)).toEqual([]);
  });
  it('novo exige chave de NF-e', () => {
    const r = checkSubmittable({
      ...ok,
      condition: 'NEW',
    });
    expect(r).toContain('Informe a chave da NF-e de compra (44 dígitos)');
  });
  it('novo com chave válida passa', () => {
    expect(
      checkSubmittable({ ...ok, condition: 'NEW', invoiceKey: validKey }),
    ).toEqual([]);
  });
  it('chave informada porém inválida é pendência mesmo em usado', () => {
    const r = checkSubmittable({ ...ok, invoiceKey: '123' });
    expect(r).toContain('A chave da NF-e informada é inválida');
  });
  it('loja sem endereço e telefone completos é pendência', () => {
    expect(checkSubmittable({ ...ok, sellerContactComplete: false })).toContain(
      'Complete o endereço e o telefone da sua loja',
    );
  });
  it('pulseira não exige número de série', () => {
    expect(
      checkSubmittable({ ...ok, kind: 'STRAP', serialNumber: null }),
    ).toEqual([]);
  });
  it('lista série, declaração, fotos de prova e foto pública faltantes', () => {
    const r = checkSubmittable({
      ...ok,
      serialNumber: ' ',
      originalityDeclared: false,
      proofPhotoCount: 2,
      publicPhotoCount: 0,
    });
    expect(r).toEqual(
      expect.arrayContaining([
        'Informe o número de série do relógio',
        'Aceite a declaração de originalidade',
        'Envie ao menos 3 fotos de prova (mostrador, fundo da caixa e peça inteira)',
        'Envie ao menos 1 foto pública do produto',
      ]),
    );
  });
});
