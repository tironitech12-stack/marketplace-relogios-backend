/* eslint-disable @typescript-eslint/no-explicit-any */
import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable, mergeMap } from 'rxjs';
import { PROOF_URL_TTL_SECONDS, StorageService } from './storage.service';

/**
 * Acrescenta `url` a toda foto (`photos[]` com `storageKey` e `purpose`) da resposta:
 * pública para PUBLIC, assinada por 60 s para PROOF. Sem Storage configurado, `url` é null.
 */
@Injectable()
export class PhotoUrlInterceptor implements NestInterceptor {
  constructor(private readonly storage: StorageService) {}

  intercept(_ctx: ExecutionContext, next: CallHandler): Observable<any> {
    return next.handle().pipe(
      mergeMap(async (body: unknown) => {
        await this.walk(body, 0);
        return body;
      }),
    );
  }

  private async walk(node: any, depth: number): Promise<void> {
    if (!node || typeof node !== 'object' || depth > 6) return;
    if (Array.isArray(node)) {
      await Promise.all(node.map((n) => this.walk(n, depth + 1)));
      return;
    }
    if (Array.isArray(node.photos)) {
      await Promise.all(
        node.photos.map(async (p: any) => {
          if (p?.storageKey && p.purpose) p.url = await this.urlFor(p);
        }),
      );
    }
    await Promise.all(
      Object.values(node).map((v) =>
        v && typeof v === 'object' && !(v instanceof Date)
          ? this.walk(v, depth + 1)
          : undefined,
      ),
    );
  }

  private async urlFor(p: { storageKey: string; purpose: string }) {
    if (!this.storage.isConfigured()) return null;
    const purpose = p.purpose === 'PROOF' ? 'PROOF' : 'PUBLIC';
    const bucket = this.storage.bucketFor(purpose);
    return purpose === 'PUBLIC'
      ? this.storage.publicUrl(bucket, p.storageKey)
      : this.storage.signedReadUrl(bucket, p.storageKey, PROOF_URL_TTL_SECONDS);
  }
}
