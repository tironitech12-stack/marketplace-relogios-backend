import { Transform } from 'class-transformer';
import {
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { UFS } from '../sellers/contact';

export const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
export const digits = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.replace(/\D/g, '') : value;

/** Endereço brasileiro validado e normalizado (CEP só dígitos, UF maiúscula). */
export class AddressDto {
  @Transform(digits)
  @Matches(/^\d{8}$/, { message: 'CEP deve ter 8 dígitos' })
  zipCode!: string;

  @Transform(trim) @IsString() @MinLength(1) @MaxLength(120) street!: string;
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(10)
  streetNumber!: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(60) complement?: string;
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(80) district!: string;
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(80) city!: string;

  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsIn(UFS, { message: 'UF inválida' })
  state!: string;
}

export class AddressWithPhoneDto extends AddressDto {
  @Transform(digits)
  @Matches(/^\d{10,11}$/, { message: 'Telefone deve ter DDD e 8 ou 9 dígitos' })
  phone!: string;
}
