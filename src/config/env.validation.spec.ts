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
});
