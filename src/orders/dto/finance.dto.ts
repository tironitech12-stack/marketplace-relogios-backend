import { Transform } from 'class-transformer';
import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

const trim = ({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value;

export class RecordPayoutDto {
  @Transform(trim) @IsString() @MinLength(8) @MaxLength(120)
  transferReference!: string;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(500)
  note?: string;
}
