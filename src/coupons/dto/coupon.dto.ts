import { Transform } from 'class-transformer';
import { IsBoolean, IsDateString, IsInt, IsOptional, IsString, Matches, Max, Min } from 'class-validator';

const normalizeCode = ({ value }: { value: unknown }) => typeof value === 'string' ? value.trim().toUpperCase() : value;

export class CreateCouponDto {
  @Transform(normalizeCode)
  @IsString()
  @Matches(/^[A-Z0-9_-]{3,32}$/)
  code!: string;

  @IsInt()
  @Min(1)
  @Max(90)
  percentOff!: number;

  @IsDateString()
  expiresAt!: string;

  @IsInt()
  @Min(1)
  maxUses!: number;
}

export class UpdateCouponDto {
  @IsBoolean()
  active!: boolean;
}

export class ValidateCouponDto {
  @Transform(normalizeCode)
  @IsString()
  @Matches(/^[A-Z0-9_-]{3,32}$/)
  code!: string;
}
