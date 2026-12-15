/** Só anúncios ativos, com estoque e de loja aprovada podem ser vistos e comprados. */
export const VISIBLE_LISTING = {
  status: 'ACTIVE',
  stock: { gte: 1 },
  seller: { status: 'APPROVED' },
} as const;
