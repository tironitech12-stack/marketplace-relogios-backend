import { IsIn, IsOptional } from 'class-validator';

export const SELLER_STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED'] as const;

export class ListSellersQueryDto {
  @IsOptional()
  @IsIn(SELLER_STATUSES, {
    message: 'Status deve ser PENDING, APPROVED, REJECTED ou SUSPENDED',
  })
  status?: (typeof SELLER_STATUSES)[number];
}
