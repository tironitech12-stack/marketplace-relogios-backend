# Carrinho e pedidos Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (inline).

**Goal:** Carrinho, checkout por loja com reserva de estoque, ciclo do pedido e monitoramento.
**Architecture:** Módulos `cart` e `orders`; dinheiro em centavos; checkout em `$transaction`; fake-prisma ganha `$transaction` com rollback, `updateMany` com decrement e modelos novos.
**Tech Stack:** NestJS 11, Prisma 6, Jest/supertest.
**Spec:** docs/superpowers/specs/2026-12-15-carrinho-pedidos-design.md

## Global Constraints
Centavos inteiros; erros em português; RLS nas tabelas novas; rotas do cliente `Roles('CUSTOMER')`; vendedor `ApprovedSellerGuard`; acesso alheio → 404.

## Review Focus
- Estoque não fica negativo com dois checkouts do mesmo item (o segundo falha 409).
- Falha na 2ª loja desfaz a 1ª (carrinho intacto, estoque intacto).
- Expiração devolve o estoque uma única vez.
- Vendedor não vê endereço antes de pago; vendedor B não age no pedido de A.
- Loja CNPJ não envia sem chave de NF-e válida.

### Task 1: Schema, migração, RLS, env, fake
- Modelos/enum; migração `…500_orders`; RLS; `COMMISSION_BPS` (padrão 1200, 0–5000) com teste de env; fake: `$transaction`, `updateMany` (decrement/increment), cart/order/orderItem.
### Task 2: Carrinho — e2e RED→GREEN (adicionar/limitar ao estoque/indisponível/listagem agrupada por loja/remover/limpar).
### Task 3: Checkout e expiração — e2e RED→GREEN (um pedido por loja, snapshot, comissão, estoque, rollback, concorrência, carrinho vazio, expiração).
### Task 4: Ciclo — e2e RED→GREEN (envio com NF-e para CNPJ, confirmação de entrega e `payoutReleaseAt`, cancelamento, endereço oculto, isolamento, admin).
### Task 5: README, suíte completa, build, commit.
