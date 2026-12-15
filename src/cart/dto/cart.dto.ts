import { IsInt, IsUUID, Max, Min } from 'class-validator';

export const MAX_LINE_QUANTITY = 10;

export class AddCartItemDto {
  @IsUUID() listingId!: string;
  @IsInt() @Min(1) @Max(MAX_LINE_QUANTITY) quantity!: number;
}

export class SetQuantityDto {
  @IsInt() @Min(1) @Max(MAX_LINE_QUANTITY) quantity!: number;
}
