import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { RegisterDto } from './register.dto';

const valido = {
  name: 'Ana',
  email: 'ana@exemplo.com',
  password: 'senha-forte-1',
  role: 'CUSTOMER',
};
const erros = async (obj: object) =>
  validate(plainToInstance(RegisterDto, obj));

describe('RegisterDto', () => {
  it('aceita um cliente válido', async () => {
    expect(await erros(valido)).toHaveLength(0);
  });

  it('rejeita role ADMIN', async () => {
    expect(await erros({ ...valido, role: 'ADMIN' })).not.toHaveLength(0);
  });

  it('rejeita senha com menos de 8 caracteres', async () => {
    expect(await erros({ ...valido, password: '1234567' })).not.toHaveLength(0);
  });

  it('rejeita e-mail inválido', async () => {
    expect(await erros({ ...valido, email: 'nao-e-email' })).not.toHaveLength(
      0,
    );
  });

  it('exige os dados da loja quando role é SELLER', async () => {
    expect(await erros({ ...valido, role: 'SELLER' })).not.toHaveLength(0);
  });

  it('aceita vendedor com dados da loja', async () => {
    const seller = {
      storeName: 'Tempo & Cia',
      document: '12345678901',
      description: 'Relógios',
    };
    expect(await erros({ ...valido, role: 'SELLER', seller })).toHaveLength(0);
  });

  it('rejeita seller enviado como lista em vez de objeto', async () => {
    const seller = {
      storeName: 'Tempo & Cia',
      document: '12345678901',
      description: 'Relógios',
    };
    expect(
      await erros({ ...valido, role: 'SELLER', seller: [seller] }),
    ).not.toHaveLength(0);
  });
});
