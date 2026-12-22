import { Transform } from 'class-transformer';
import { IsInt, IsOptional, IsString, IsUrl, MaxLength, Min, MinLength } from 'class-validator';

const trim = ({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value;

export class RecordPayoutDto {
  @IsInt() @Min(1)
  destinationVersion!: number;

  @Transform(trim) @IsString() @MinLength(8) @MaxLength(120)
  transferReference!: string;

  @IsOptional() @IsUrl({ protocols: ['https'], require_protocol: true }) @MaxLength(500)
  receiptUrl?: string;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(500)
  note?: string;
}
