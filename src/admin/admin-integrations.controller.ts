import { Controller, Get, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';

@Controller('admin/integrations')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
export class AdminIntegrationsController {
  constructor(private readonly config: ConfigService) {}

  @Get()
  status() {
    return {
      database: { configured: !!this.config.get<string>('DATABASE_URL') },
      storage: { configured: !!this.config.get<string>('SUPABASE_URL') && !!this.config.get<string>('SUPABASE_SERVICE_ROLE_KEY'), publicBucket: this.config.get<string>('STORAGE_PUBLIC_BUCKET') ?? 'listing-public', proofBucket: this.config.get<string>('STORAGE_PROOF_BUCKET') ?? 'listing-proof' },
      payments: { provider: 'Asaas', enabled: false },
      commissionBps: this.config.get<number>('COMMISSION_BPS') ?? 1200,
    };
  }
}
