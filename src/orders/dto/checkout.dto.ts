import { Transform } from 'class-transformer';
import { IsString, MaxLength, MinLength } from 'class-validator';
import { AddressWithPhoneDto, trim } from '../../common/address.dto';

/** Entrega: nome de quem recebe, telefone e endereço. */
export class CheckoutDto extends AddressWithPhoneDto {
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  recipientName!: string;
}
