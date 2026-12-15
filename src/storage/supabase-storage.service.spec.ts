/* eslint-disable @typescript-eslint/no-explicit-any */
import { ConfigService } from '@nestjs/config';

const api: any = {};
jest.mock('@supabase/supabase-js', () => ({
  createClient: () => ({ storage: { from: () => api } }),
}));

import { SupabaseStorageService } from './supabase-storage.service';

const cfg = (over: Record<string, string> = {}) => {
  const values: Record<string, string> = {
    SUPABASE_URL: 'https://x.supabase.co',
    SUPABASE_SERVICE_ROLE_KEY: 'chave-de-teste',
    STORAGE_PUBLIC_BUCKET: 'pub',
    STORAGE_PROOF_BUCKET: 'priv',
    ...over,
  };
  return {
    get: (k: string) => values[k],
    getOrThrow: (k: string) => values[k],
  } as unknown as ConfigService;
};

describe('SupabaseStorageService', () => {
  it('só está configurado com URL e chave', () => {
    expect(new SupabaseStorageService(cfg()).isConfigured()).toBe(true);
    expect(
      new SupabaseStorageService(cfg({ SUPABASE_URL: '' })).isConfigured(),
    ).toBe(false);
  });

  it('escolhe o bucket pelo propósito', () => {
    const s = new SupabaseStorageService(cfg());
    expect(s.bucketFor('PUBLIC')).toBe('pub');
    expect(s.bucketFor('PROOF')).toBe('priv');
  });

  it('gera o ticket de envio a partir da URL assinada', async () => {
    api.createSignedUploadUrl = async () => ({
      data: { signedUrl: 'https://x/upload', token: 'tk', path: 'a/b.jpg' },
      error: null,
    });
    const t = await new SupabaseStorageService(cfg()).createUploadTicket(
      'pub',
      'a/b.jpg',
    );
    expect(t).toMatchObject({ uploadUrl: 'https://x/upload', token: 'tk' });
    expect(t.expiresInSeconds).toBe(7200);
  });

  it('devolve null quando o arquivo não existe e lança nos outros erros', async () => {
    const s = new SupabaseStorageService(cfg());
    api.info = async () => ({
      data: null,
      error: { message: 'Object not found', statusCode: '404' },
    });
    expect(await s.getObjectInfo('pub', 'a.jpg')).toBeNull();
    api.info = async () => ({
      data: null,
      error: { message: 'boom', statusCode: '500' },
    });
    await expect(s.getObjectInfo('pub', 'a.jpg')).rejects.toThrow(
      /armazenamento/i,
    );
  });

  it('lê tamanho e tipo do arquivo', async () => {
    api.info = async () => ({
      data: { size: 123, contentType: 'image/png' },
      error: null,
    });
    expect(
      await new SupabaseStorageService(cfg()).getObjectInfo('pub', 'a.png'),
    ).toEqual({ size: 123, contentType: 'image/png' });
  });

  it('monta URL pública e URL assinada de leitura', async () => {
    api.getPublicUrl = (p: string) => ({
      data: { publicUrl: `https://x/public/${p}` },
    });
    api.createSignedUrl = async () => ({
      data: { signedUrl: 'https://x/signed' },
      error: null,
    });
    const s = new SupabaseStorageService(cfg());
    expect(s.publicUrl('pub', 'a.jpg')).toBe('https://x/public/a.jpg');
    expect(await s.signedReadUrl('priv', 'a.jpg', 60)).toBe('https://x/signed');
  });
});
