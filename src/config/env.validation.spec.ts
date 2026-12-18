import { validateEnv } from './env.validation';

describe('validateEnv', () => {
  const base = {
    DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
    JWT_SECRET: 'segredo-de-teste-123456',
  };

  it('falha citando JWT_SECRET quando ele não existe', () => {
    expect(() => validateEnv({ DATABASE_URL: base.DATABASE_URL })).toThrow(
      /JWT_SECRET/,
    );
  });

  it('falha citando DATABASE_URL quando ele não existe', () => {
    expect(() => validateEnv({ JWT_SECRET: base.JWT_SECRET })).toThrow(
      /DATABASE_URL/,
    );
  });

  it('aplica os padrões JWT_EXPIRES_IN=1d e PORT=3000', () => {
    const env = validateEnv(base);
    expect(env.JWT_EXPIRES_IN).toBe('1d');
    expect(env.PORT).toBe(3000);
  });

  it('COMMISSION_BPS vale 1200 (12%) por padrão e aceita 0 a 5000', () => {
    expect(validateEnv(base).COMMISSION_BPS).toBe(1200);
    expect(validateEnv({ ...base, COMMISSION_BPS: '800' }).COMMISSION_BPS).toBe(
      800,
    );
    expect(() => validateEnv({ ...base, COMMISSION_BPS: '6000' })).toThrow(
      /COMMISSION_BPS/,
    );
    expect(() => validateEnv({ ...base, COMMISSION_BPS: '-1' })).toThrow(
      /COMMISSION_BPS/,
    );
  });

  it('Storage é opcional e tem buckets padrão', () => {
    const env = validateEnv(base);
    expect(env.SUPABASE_URL).toBe('');
    expect(env.SUPABASE_SERVICE_ROLE_KEY).toBe('');
    expect(env.STORAGE_PUBLIC_BUCKET).toBe('listing-public');
    expect(env.STORAGE_PROOF_BUCKET).toBe('listing-proof');
  });

  it('sandbox só aceita banco local e chave de homologação', () => {
    const local = { ...base, DATABASE_URL: 'postgresql://demo@127.0.0.1:55432/dialharbor_homologacao', ASAAS_ENVIRONMENT: 'sandbox' };
    expect(validateEnv(local).ASAAS_ENVIRONMENT).toBe('sandbox');
    expect(() => validateEnv({ ...base, ASAAS_ENVIRONMENT: 'sandbox' })).toThrow(/banco local/);
    expect(() => validateEnv({ ...local, ASAAS_API_KEY: '$aact_prod_example' })).toThrow(/chave nova do sandbox/);
    expect(validateEnv({ ...local, ASAAS_API_KEY: '$aact_hmlg_example' }).ASAAS_API_KEY).toBe('$aact_hmlg_example');
  });
});
