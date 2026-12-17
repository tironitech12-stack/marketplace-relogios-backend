import { IsIn, IsString, IsUUID, Matches } from 'class-validator';
import { Transform } from 'class-transformer';
import { CheckoutDto } from './checkout.dto';

export class PaymentCheckoutDto extends CheckoutDto {
  @IsIn(['PIX', 'CREDIT_CARD', 'BOLETO'])
  method!: 'PIX' | 'CREDIT_CARD' | 'BOLETO';

  @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.replace(/\D/g, '') : value)
  @Matches(/^(\d{11}|\d{14})$/, { message: 'Informe CPF ou CNPJ do pagador' })
  document!: string;

  @IsString() @IsUUID()
  requestKey!: string;
}
