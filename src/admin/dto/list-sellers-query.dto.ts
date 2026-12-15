import { IsIn, IsOptional } from 'class-validator';

export const SELLER_STATUSES = ['PENDING', 'APPROVED', 'REJECTED'] as const;

export class ListSellersQueryDto {
  @IsOptional()
  @IsIn(SELLER_STATUSES, {
    message: 'Status deve ser PENDING, APPROVED ou REJECTED',
  })
  status?: (typeof SELLER_STATUSES)[number];
}
