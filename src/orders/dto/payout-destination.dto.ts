import { IsIn, IsInt, IsOptional, IsString, Matches, MaxLength, Min, MinLength } from 'class-validator';

export class SavePayoutDestinationDto {
  @IsIn(['PIX', 'BANK']) kind!: 'PIX' | 'BANK';
  @IsString() @MinLength(3) @MaxLength(120) holderName!: string;
  @Matches(/^(\d{11}|\d{14})$/) holderDocument!: string;
  @IsOptional() @IsIn(['CPF', 'CNPJ', 'EMAIL', 'PHONE', 'EVP']) pixKeyType?: string;
  @IsOptional() @IsString() @MaxLength(120) pixKey?: string;
  @IsOptional() @Matches(/^\d{3,8}$/) bankCode?: string;
  @IsOptional() @Matches(/^\d{1,10}$/) agency?: string;
  @IsOptional() @Matches(/^\d{1,20}$/) account?: string;
  @IsOptional() @Matches(/^[\dXx]{1,2}$/) accountDigit?: string;
  @IsOptional() @IsIn(['CHECKING', 'SAVINGS']) accountType?: string;
}

export class ReviewPayoutDestinationDto {
  @IsOptional() @IsString() @MaxLength(500) note?: string;
  @IsInt() @Min(1) expectedVersion!: number;
}
