import { PrismaService } from './prisma.service';

// Só o ciclo de vida do serviço está em teste: o cliente real exige o motor
// nativo do Prisma, que não é necessário aqui.
jest.mock('@prisma/client', () => ({
  PrismaClient: class {
    async $connect() {}
    async $disconnect() {}
  },
}));

describe('PrismaService', () => {
  it('conecta ao banco ao iniciar o módulo', async () => {
    const service = new PrismaService();
    const connect = jest.spyOn(service, '$connect').mockResolvedValue();

    await service.onModuleInit();

    expect(connect).toHaveBeenCalledTimes(1);
  });

  it('desconecta do banco ao encerrar o módulo', async () => {
    const service = new PrismaService();
    const disconnect = jest.spyOn(service, '$disconnect').mockResolvedValue();

    await service.onModuleDestroy();

    expect(disconnect).toHaveBeenCalledTimes(1);
  });
});
