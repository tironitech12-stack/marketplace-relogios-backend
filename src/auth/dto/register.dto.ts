import { Transform, Type } from 'class-transformer';
import {
  IsDefined,
  IsEmail,
  IsIn,
  IsObject,
  IsNotEmpty,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

export class SellerDataDto {
  @IsString()
  @IsNotEmpty({ message: 'Informe o nome da loja' })
  @MaxLength(120)
  storeName!: string;

  @Transform(({ value }) =>
    typeof value === 'string' ? value.replace(/\D/g, '') : value,
  )
  @Matches(/^(\d{11}|\d{14})$/, {
    message: 'Informe um CPF (11 dígitos) ou CNPJ (14 dígitos) válido',
  })
  document!: string;

  @IsString()
  @IsNotEmpty({ message: 'Descreva o que a loja vende' })
  @MaxLength(1000)
  description!: string;
}

export class RegisterDto {
  @IsString()
  @IsNotEmpty({ message: 'Informe o nome' })
  @MaxLength(120)
  name!: string;

  @IsEmail({}, { message: 'Informe um e-mail válido' })
  email!: string;

  // bcrypt só considera os primeiros 72 bytes da senha
  @IsString()
  @MinLength(8, { message: 'A senha deve ter pelo menos 8 caracteres' })
  @MaxLength(72)
  password!: string;

  @IsIn(['CUSTOMER', 'SELLER'], { message: 'Escolha entre cliente e vendedor' })
  role!: 'CUSTOMER' | 'SELLER';

  @ValidateIf((o: RegisterDto) => o.role === 'SELLER')
  @IsDefined({ message: 'Dados da loja são obrigatórios para vendedores' })
  @IsObject({ message: 'Dados da loja devem ser um objeto' })
  @ValidateNested()
  @Type(() => SellerDataDto)
  seller?: SellerDataDto;
}
