import { Transform } from 'class-transformer';
import {
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { trim } from '../../common/address.dto';

export const ORDER_STATUSES = [
  'PENDING_PAYMENT',
  'PAID',
  'SHIPPED',
  'DELIVERED',
  'CANCELLED',
] as const;

export class ShipOrderDto {
  @Transform(trim)
  @IsString({ message: 'Informe o código de rastreio' })
  @MinLength(4, { message: 'Código de rastreio muito curto' })
  @MaxLength(60)
  trackingCode!: string;

  /** Chave da NF-e da venda: obrigatória para loja com CNPJ. */
  @IsOptional() @Transform(trim) @IsString() @MaxLength(60) invoiceKey?: string;
}

export class UpdateTrackingDto {
  @Transform(trim)
  @IsString({ message: 'Informe o código de rastreio' })
  @MinLength(4, { message: 'Código de rastreio muito curto' })
  @MaxLength(60)
  trackingCode!: string;
}

export class ListOrdersQueryDto {
  @IsOptional()
  @IsIn(ORDER_STATUSES, { message: 'Status de pedido inválido' })
  status?: (typeof ORDER_STATUSES)[number];
}
