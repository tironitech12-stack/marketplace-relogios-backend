import { Transform } from 'class-transformer';
import { IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';
import { AddressWithPhoneDto, trim } from '../../common/address.dto';

/** Entrega: nome de quem recebe, telefone e endereço. */
export class CheckoutDto extends AddressWithPhoneDto {
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  recipientName!: string;

  @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim().toUpperCase() : value)
  @IsOptional()
  @IsString()
  @Matches(/^[A-Z0-9_-]{3,32}$/)
  couponCode?: string;

  @IsOptional() @IsInt() @Min(0) @Max(100_000_000)
  shippingQuoteCents?: number;

  @IsOptional() @IsInt() @Min(0) @Max(100_000_000)
  expectedTotalCents?: number;
}
