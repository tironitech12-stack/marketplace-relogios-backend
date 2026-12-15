import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDefined,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class WatchSpecDto {
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(60) category!: string;
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(60) movement!: string;
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  caseMaterial!: string;
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(60) strap!: string;
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(60) dial!: string;
  @IsInt() @Min(10) @Max(80) diameterMm!: number;
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(60) glass!: string;
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  waterResistance!: string;
  @IsArray()
  @ArrayMaxSize(6)
  @IsString({ each: true })
  @MaxLength(120, { each: true })
  highlights!: string[];
}

export class StrapSpecDto {
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(60) material!: string;
  @IsInt() @Min(6) @Max(40) widthMm!: number;
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(60) color!: string;
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(60) finish!: string;
}

export class CreateListingDto {
  @IsIn(['WATCH', 'STRAP']) kind!: 'WATCH' | 'STRAP';
  @Transform(trim) @IsString() @MinLength(3) @MaxLength(120) title!: string;
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(60) brand!: string;
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  description!: string;
  @IsInt() @Min(1) @Max(100_000_000) priceCents!: number;
  @IsOptional() @IsInt() @Min(0) @Max(10_000_000) shippingCents?: number;
  @IsOptional() @IsInt() @Min(1) @Max(1000) stock?: number;
  @IsIn(['NEW', 'USED']) condition!: 'NEW' | 'USED';
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(60)
  serialNumber?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(60) invoiceKey?: string;
  @IsOptional() @IsBoolean() hasPapers?: boolean;
  @IsOptional() @IsBoolean() originalityDeclared?: boolean;

  @ValidateIf((o: CreateListingDto) => o.kind === 'WATCH')
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => WatchSpecDto)
  watch?: WatchSpecDto;

  @ValidateIf((o: CreateListingDto) => o.kind === 'STRAP')
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => StrapSpecDto)
  strap?: StrapSpecDto;
}

/** Edição: todos os campos opcionais; `watch`/`strap`, se enviados, substituem a ficha inteira. */
export class UpdateListingDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(3)
  @MaxLength(120)
  title?: string;
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  brand?: string;
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  description?: string;
  @IsOptional() @IsInt() @Min(1) @Max(100_000_000) priceCents?: number;
  @IsOptional() @IsInt() @Min(0) @Max(10_000_000) shippingCents?: number;
  @IsOptional() @IsInt() @Min(1) @Max(1000) stock?: number;
  @IsOptional() @IsIn(['NEW', 'USED']) condition?: 'NEW' | 'USED';
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(60)
  serialNumber?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(60) invoiceKey?: string;
  @IsOptional() @IsBoolean() hasPapers?: boolean;
  @IsOptional() @IsBoolean() originalityDeclared?: boolean;
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => WatchSpecDto)
  watch?: WatchSpecDto;
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => StrapSpecDto)
  strap?: StrapSpecDto;
}

export class AddPhotoDto {
  @IsString()
  @MinLength(5)
  @MaxLength(200)
  @Matches(/^[A-Za-z0-9._\-/]+$/, {
    message: 'A chave da foto tem caracteres inválidos',
  })
  storageKey!: string;
  @IsIn(['PUBLIC', 'PROOF']) purpose!: 'PUBLIC' | 'PROOF';
}

export class UploadUrlDto {
  @IsIn(['PUBLIC', 'PROOF']) purpose!: 'PUBLIC' | 'PROOF';
  @IsIn(['image/jpeg', 'image/png', 'image/webp'], {
    message: 'Envie uma imagem JPEG, PNG ou WebP',
  })
  contentType!: 'image/jpeg' | 'image/png' | 'image/webp';
}
