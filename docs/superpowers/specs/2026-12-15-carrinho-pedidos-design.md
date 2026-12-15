# Carrinho e pedidos — Design

Data: 2026-12-15 · Status: decisões aprovadas pelo usuário no chat ("ok")

## Intenção
O cliente monta um carrinho, fecha a compra e acompanha o pedido; o vendedor envia;
o admin enxerga o fluxo todo. O pagamento (Asaas) é uma etapa seguinte: aqui o pedido
nasce `PENDING_PAYMENT` e a confirmação de pagamento é um método interno (`markPaid`)
que o webhook do Asaas vai chamar.

## Decisões aprovadas
1. **Reserva de estoque por 30 minutos.** Checkout baixa o estoque; sem pagamento em 30 min o pedido é cancelado e o estoque devolvido. Só Pix e cartão no início (confirmação imediata).
2. **Pedido por loja.** O carrinho aceita várias lojas; o checkout cria um pedido por loja, cada um com frete, rastreio e (futuramente) cobrança e devolução próprios.
3. **Prazos.** Arrependimento: 7 dias após o recebimento. Reclamação por defeito/falsificação: 90 dias. Repasse ao vendedor liberado 7 dias após a entrega confirmada (`payoutReleaseAt`). Comissão 12% sobre os produtos (sem frete), em snapshot no pedido. (Prazos a confirmar com advogado.)

## Objetivos
Carrinho por cliente; checkout atômico (tudo ou nada); estoque nunca negativo mesmo com compras simultâneas; histórico imutável (snapshot de título, preço, comissão); vendedor só vê/age nos próprios pedidos; admin vê tudo.

## Não-objetivos (próximas etapas)
Cobrança Asaas/webhook, repasse efetivo, disputas/reembolso, emissão de NF-e/recibo, cálculo de frete por CEP, avaliações.

## Modelo
- `CartItem(id, userId, listingId, quantity, createdAt; unique userId+listingId)`.
- `Order(id, buyerId, sellerId, status, subtotalCents, shippingCents, totalCents, commissionBps, commissionCents, sellerNetCents, recipientName, phone, zipCode, street, streetNumber, complement?, district, city, state, expiresAt, paidAt?, shippedAt?, trackingCode?, saleInvoiceKey?, deliveredAt?, payoutReleaseAt?, cancelledAt?, cancelReason?, createdAt)`.
- `OrderItem(id, orderId, listingId, title, brand, unitPriceCents, shippingCents, quantity)`.
- `OrderStatus`: PENDING_PAYMENT → PAID → SHIPPED → DELIVERED; PENDING_PAYMENT → CANCELLED.
- Frete do pedido = soma do frete de cada linha (uma vez por anúncio, não por unidade). Comissão = floor(subtotal × bps / 10000); `sellerNetCents = total − comissão`.
- Comissão padrão vem de `COMMISSION_BPS` (padrão 1200); edição pelo admin fica para depois.

## Rotas
- Cliente (`CUSTOMER`): `GET/DELETE /cart`, `POST /cart/items {listingId, quantity}`, `PATCH/DELETE /cart/items/:listingId`; `POST /orders` (endereço de entrega no corpo), `GET /orders`, `GET /orders/:id`, `POST /orders/:id/cancel` (só PENDING_PAYMENT), `POST /orders/:id/confirm-delivery` (SHIPPED → DELIVERED).
- Vendedor aprovado: `GET /seller/orders`, `GET /seller/orders/:id`, `POST /seller/orders/:id/ship {trackingCode, invoiceKey?}` (PAID → SHIPPED; loja CNPJ **exige** chave de NF-e da venda válida).
- Admin: `GET /admin/orders?status=`, `GET /admin/orders/:id`.
- O vendedor só vê o endereço do comprador depois do pagamento.

## Regras e riscos tratados
Disponível = anúncio ACTIVE, loja APPROVED, estoque suficiente (mesma regra da vitrine). Baixa de estoque condicional (`stock >= qtd`) dentro da transação; falha em qualquer linha desfaz tudo e o carrinho permanece. Expiração por rotina periódica idempotente (desligada em testes). Acesso a pedido alheio → 404.
