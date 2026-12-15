import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class RejectSellerDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: 'Informe o motivo da rejeição' })
  @IsNotEmpty({ message: 'Informe o motivo da rejeição' })
  @MaxLength(500)
  reason!: string;
}
