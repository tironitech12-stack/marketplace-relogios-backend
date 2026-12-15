import { Transform, Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export const SORTS = ['newest', 'price_asc', 'price_desc'] as const;

export class ListListingsQueryDto {
  @IsOptional() @Transform(trim) @IsString() @MaxLength(80) q?: string;
  @IsOptional() @IsIn(['WATCH', 'STRAP']) kind?: 'WATCH' | 'STRAP';
  @IsOptional() @Transform(trim) @IsString() @MaxLength(60) brand?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(60) category?: string;
  @IsOptional() @IsIn(['NEW', 'USED']) condition?: 'NEW' | 'USED';
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) minPrice?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) maxPrice?: number;
  @IsOptional() @IsIn(SORTS) sort: (typeof SORTS)[number] = 'newest';
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page: number = 1;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(50) pageSize: number =
    12;
}
