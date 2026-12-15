import { Transform } from 'class-transformer';
import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export const LISTING_STATUSES = [
  'DRAFT',
  'IN_REVIEW',
  'ACTIVE',
  'REJECTED',
  'SUSPENDED',
] as const;

export class ListAdminListingsQueryDto {
  @IsOptional()
  @IsIn(LISTING_STATUSES, { message: 'Status de anúncio inválido' })
  status?: (typeof LISTING_STATUSES)[number];
}

export class ReasonDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: 'Informe o motivo' })
  @IsNotEmpty({ message: 'Informe o motivo' })
  @MaxLength(500)
  reason!: string;
}
