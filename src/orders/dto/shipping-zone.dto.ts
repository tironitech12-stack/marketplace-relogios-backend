import { Transform } from 'class-transformer';
import { IsInt, IsString, Matches, Max, Min } from 'class-validator';

const digits = ({ value }: { value: unknown }) => typeof value === 'string' ? value.replace(/\D/g, '') : value;

export class CreateShippingZoneDto {
  @Transform(digits) @Matches(/^\d{8}$/) cepStart!: string;
  @Transform(digits) @Matches(/^\d{8}$/) cepEnd!: string;
  @IsInt() @Min(0) @Max(10_000_000) priceCents!: number;
  @IsInt() @Min(1) @Max(90) minDays!: number;
  @IsInt() @Min(1) @Max(90) maxDays!: number;
}

export class ShippingQuoteDto {
  @Transform(digits) @IsString() @Matches(/^\d{8}$/) zipCode!: string;
}
