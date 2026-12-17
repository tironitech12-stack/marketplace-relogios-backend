import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import {
  IsInt,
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
  return env;
}
