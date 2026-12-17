export type PhotoPurpose = 'PUBLIC' | 'PROOF';
export type UploadTicket = {
  uploadUrl: string;
  token: string;
  expiresInSeconds: number;
};
export type ObjectInfo = { size: number; contentType: string };

export const ALLOWED_IMAGE_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;
export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
export const PROOF_URL_TTL_SECONDS = 60;

/** Contrato do armazenamento de fotos; a implementação real usa o Supabase Storage. */
export abstract class StorageService {
  abstract isConfigured(): boolean;
  abstract bucketFor(purpose: PhotoPurpose): string;
  abstract createUploadTicket(
    bucket: string,
    path: string,
  ): Promise<UploadTicket>;
  /** `null` quando o arquivo não existe. */
  abstract getObjectInfo(
    bucket: string,
    path: string,
  ): Promise<ObjectInfo | null>;
  abstract remove(bucket: string, path: string): Promise<void>;
  abstract copyObject(sourceBucket: string, sourcePath: string, destinationBucket: string, destinationPath: string, contentType: string): Promise<void>;
  abstract publicUrl(bucket: string, path: string): string;
  abstract signedReadUrl(
    bucket: string,
    path: string,
    ttlSeconds: number,
  ): Promise<string>;
}
