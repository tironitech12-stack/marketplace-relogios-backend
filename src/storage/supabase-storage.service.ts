/* eslint-disable @typescript-eslint/no-unsafe-assignment */
import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import {
  ObjectInfo,
  PhotoPurpose,
  StorageService,
  UploadTicket,
} from './storage.service';

/** URL de envio do Supabase vale 2 horas. */
const UPLOAD_TTL_SECONDS = 7200;
const fail = () =>
  new ServiceUnavailableException(
    'Falha ao falar com o armazenamento de fotos',
  );

@Injectable()
export class SupabaseStorageService extends StorageService {
  private client?: SupabaseClient;

  constructor(private readonly config: ConfigService) {
    super();
  }

  isConfigured() {
    return (
      !!this.config.get<string>('SUPABASE_URL') &&
      !!this.config.get<string>('SUPABASE_SERVICE_ROLE_KEY')
    );
  }

  bucketFor(purpose: PhotoPurpose) {
    return (
      (purpose === 'PUBLIC'
        ? this.config.get<string>('STORAGE_PUBLIC_BUCKET')
        : this.config.get<string>('STORAGE_PROOF_BUCKET')) ??
      (purpose === 'PUBLIC' ? 'listing-public' : 'listing-proof')
    );
  }

  private bucket(name: string) {
    this.client ??= createClient(
      this.config.getOrThrow<string>('SUPABASE_URL'),
      this.config.getOrThrow<string>('SUPABASE_SERVICE_ROLE_KEY'),
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
    return this.client.storage.from(name);
  }

  async createUploadTicket(
    bucket: string,
    path: string,
  ): Promise<UploadTicket> {
    const { data, error } =
      await this.bucket(bucket).createSignedUploadUrl(path);
    if (error || !data) throw fail();
    return {
      uploadUrl: data.signedUrl,
      token: data.token,
      expiresInSeconds: UPLOAD_TTL_SECONDS,
    };
  }

  async getObjectInfo(
    bucket: string,
    path: string,
  ): Promise<ObjectInfo | null> {
    const { data, error } = await this.bucket(bucket).info(path);
    if (error) {
      const e = error as { message?: string; statusCode?: string };
      if (e.statusCode === '404' || /not.?found/i.test(e.message ?? ''))
        return null;
      throw fail();
    }
    return { size: data?.size ?? 0, contentType: data?.contentType ?? '' };
  }

  async remove(bucket: string, path: string) {
    const { error } = await this.bucket(bucket).remove([path]);
    if (error) throw fail();
  }

  async copyObject(sourceBucket: string, sourcePath: string, destinationBucket: string, destinationPath: string, contentType: string) {
    const { data, error } = await this.bucket(sourceBucket).download(sourcePath);
    if (error || !data) throw fail();
    if (data.size > 5 * 1024 * 1024) throw fail();
    const uploaded = await this.bucket(destinationBucket).upload(destinationPath, data, { contentType, upsert: false });
    if (uploaded.error) throw fail();
  }

  publicUrl(bucket: string, path: string) {
    return this.bucket(bucket).getPublicUrl(path).data.publicUrl;
  }

  async signedReadUrl(bucket: string, path: string, ttlSeconds: number) {
    const { data, error } = await this.bucket(bucket).createSignedUrl(
      path,
      ttlSeconds,
    );
    if (error || !data) throw fail();
    return data.signedUrl;
  }
}
