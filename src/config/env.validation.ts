import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import {
  IsInt,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  Min,
  MinLength,
  validateSync,
} from 'class-validator';

export class EnvVars {
  @IsString()
  @IsNotEmpty()
  DATABASE_URL!: string;

  @IsString()
  @MinLength(16)
  JWT_SECRET!: string;

  @IsString()
  JWT_EXPIRES_IN: string = '1d';

  @IsOptional()
  @IsString()
  CORS_ORIGINS: string = '';

  @IsInt()
  PORT: number = 3000;

  @IsOptional()
  @IsString()
  SUPABASE_URL: string = '';

  @IsOptional()
  @IsString()
  SUPABASE_SERVICE_ROLE_KEY: string = '';

  @IsOptional() @IsString() ASAAS_API_KEY: string = '';

  @IsOptional() @IsString() ASAAS_WEBHOOK_TOKEN: string = '';

  @IsIn(['production', 'sandbox']) ASAAS_ENVIRONMENT: string = 'production';

  @IsString() APP_PUBLIC_URL: string = 'https://marketplace-relogios12.vercel.app';

  @IsOptional() @IsString() RESEND_API_KEY: string = '';

  @IsOptional() @IsString() EMAIL_FROM: string = '';

  @IsOptional() @IsString() EMAIL_NOTIFICATIONS_START_AT: string = '';

  @IsString()
  STORAGE_PUBLIC_BUCKET: string = 'listing-public';

  @IsString()
  STORAGE_PROOF_BUCKET: string = 'listing-proof';

  /** Comissão da plataforma em pontos-base (1200 = 12%). */
  @IsInt()
  @Min(0)
  @Max(5000)
  COMMISSION_BPS: number = 1200;
}

export function validateEnv(config: Record<string, unknown>): EnvVars {
  const env = plainToInstance(EnvVars, config, {
    enableImplicitConversion: true,
  });
  const errors = validateSync(env, { skipMissingProperties: false });
  if (errors.length > 0) {
    const detalhes = errors
      .map(
        (e) =>
          `${e.property}: ${Object.values(e.constraints ?? {}).join(', ')}`,
      )
      .join('; ');
    throw new Error(`Variáveis de ambiente inválidas — ${detalhes}`);
  }
  if (env.ASAAS_ENVIRONMENT === 'sandbox') {
    let db: URL;
    try { db = new URL(env.DATABASE_URL); } catch { throw new Error('DATABASE_URL inválida para o sandbox'); }
    if (db.hostname !== '127.0.0.1' || db.port !== '55432' || db.pathname !== '/dialharbor_homologacao')
      throw new Error('Sandbox Asaas exige o banco local 127.0.0.1:55432/dialharbor_homologacao');
    if (env.ASAAS_API_KEY && !env.ASAAS_API_KEY.startsWith('$aact_hmlg_'))
      throw new Error('ASAAS_API_KEY deve ser uma chave nova do sandbox ($aact_hmlg_)');
  }
  return env;
}
