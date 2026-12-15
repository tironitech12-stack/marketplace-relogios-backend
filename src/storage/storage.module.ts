import { Global, Module } from '@nestjs/common';
import { PhotoUrlInterceptor } from './photo-url.interceptor';
import { StorageService } from './storage.service';
import { SupabaseStorageService } from './supabase-storage.service';

@Global()
@Module({
  providers: [
    { provide: StorageService, useClass: SupabaseStorageService },
    PhotoUrlInterceptor,
  ],
  exports: [StorageService, PhotoUrlInterceptor],
})
export class StorageModule {}
