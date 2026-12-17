import { IsIn, IsInt, IsOptional, IsString, MaxLength, Min, Max } from 'class-validator';
import { Transform } from 'class-transformer';

const trim = ({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value;

export class RequestReturnDto {
  @IsIn(['WITHDRAWAL', 'DEFECT', 'OTHER'])
  reason!: 'WITHDRAWAL' | 'DEFECT' | 'OTHER';

  @IsOptional() @Transform(trim) @IsString() @MaxLength(1000)
  details?: string;
}

export class ReviewSellerDto {
  @IsInt() @Min(1) @Max(5)
  rating!: number;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(1000)
  comment?: string;
}

export class AdminDecisionDto {
  @IsOptional() @Transform(trim) @IsString() @MaxLength(1000)
  note?: string;
}

export class RefundRecordedDto {
  @Transform(trim) @IsString() @MaxLength(120)
  refundReference!: string;
}
