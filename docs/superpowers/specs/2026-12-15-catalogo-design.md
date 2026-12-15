# Catálogo de anúncios (relógios e pulseiras) — Design

Data: 2026-12-15 · Status: aprovado pelo usuário no chat ("pode seguir")

## Intenção
Vendedores aprovados anunciam relógios e pulseiras; o admin analisa cada anúncio
e a prova de originalidade; clientes navegam numa vitrine pública. Só produtos
**originais** são aceitos, novos ou usados.

## Objetivos
- Anúncio único com campos comuns + ficha técnica por tipo (relógio / pulseira).
- Fluxo DRAFT → IN_REVIEW → ACTIVE / REJECTED (motivo obrigatório); vendedor edita e reenvia.
- Prova de originalidade privada (só vendedor dono e admin).
- Vitrine pública: busca, filtros, ordenação, paginação, slug estável (`/relogios/<slug>`, `/pulseiras/<slug>`).
- Dados do vendedor e preço total (com frete) visíveis ao público (Decreto 7.962/2013).
- Trilha de auditoria das decisões do admin.

## Não-objetivos (planos futuros)
Carrinho, pedidos, pagamento/comissão (Asaas), emissão de NF-e/NFS-e, upload real de
arquivos pelo servidor, denúncias de compradores, integração do frontend.

## Abordagem escolhida
Tabela base `Listing` + fichas 1:1 `WatchSpec` / `StrapSpec`.
Alternativas descartadas: (A) uma tabela com JSON — filtros frágeis; (B) tabelas
separadas — duplica preço, estoque, estado e aprovação.
Fotos: o servidor guarda só a chave do arquivo (`storageKey`); o envio é direto ao
Supabase Storage por URL assinada (fora deste plano — aqui só o registro/validação das chaves).
Prova de originalidade: fotos em bucket privado; vitrine só expõe fotos públicas.

## Regras de originalidade e nota fiscal
| Condição | Vendedor | Exigido para enviar à análise |
|---|---|---|
| NEW | CNPJ (14 dígitos) | chave NF-e de compra (44 dígitos, formato + dígito verificador válidos), nº de série, ≥3 fotos de prova |
| NEW | CPF (11 dígitos) | nota original da compra (chave 44 dígitos válida), nº de série, ≥3 fotos de prova |
| USED | qualquer | nº de série e ≥3 fotos de prova; nota/papéis opcionais |
- Selo `verifiedOriginal` só quando o admin aprova **e** há comprovante (chave de nota ou papéis declarados). Usado sem comprovante pode ser aprovado, sem selo.
- Declaração de originalidade (`originalityDeclared`) obrigatória; sem ela não envia.
- Validação da chave NF-e: `^\d{44}$` + dígito verificador (módulo 11). Consulta oficial na SEFAZ é manual pelo admin (API paga fica para depois).

## Modelo de dados (resumo)
- `Listing`: id, sellerId→SellerProfile, kind (WATCH|STRAP), slug único, title, brand, description, priceCents, shippingCents, stock, condition (NEW|USED), status (DRAFT|IN_REVIEW|ACTIVE|REJECTED|SUSPENDED), rejectionReason, serialNumber, invoiceKey?, hasPapers, originalityDeclared, verifiedOriginal, reviewedAt, reviewedById, createdAt, updatedAt.
- `WatchSpec`: listingId PK, category, movement, caseMaterial, strap, dial, diameterMm, glass, waterResistance, highlights[].
- `StrapSpec`: listingId PK, material, widthMm, color, finish.
- `ListingPhoto`: id, listingId, storageKey, purpose (PUBLIC|PROOF), position.
- `ListingReviewLog`: id, listingId, adminId, action, reason, createdAt.
- RLS habilitado em todas as tabelas novas (acesso só pela API).

## Rotas
- Vendedor aprovado (`ApprovedSellerGuard`): `POST/GET/PATCH/DELETE /seller/listings`, `POST /seller/listings/:id/submit`, `POST /seller/listings/:id/photos`.
- Admin: `GET /admin/listings?status=`, `GET /admin/listings/:id` (inclui provas), `POST …/approve`, `POST …/reject {reason}`, `POST …/suspend {reason}`.
- Público: `GET /listings` (q, kind, brand, category, condition, minPrice, maxPrice, sort, page, pageSize ≤ 50), `GET /listings/:slug` — só ACTIVE; nunca expõe serial, chave de nota nem fotos de prova.

## Decisões deste design (minhas, justificadas)
- Dinheiro em centavos inteiros (sem float).
- Slug = título normalizado + sufixo curto aleatório (evita colisão; estável após criado).
- Editar anúncio ACTIVE volta para IN_REVIEW (impede trocar o produto após aprovado).
- Vendedor só vê/edita os próprios anúncios; acesso de outro vendedor devolve 404.
- Suspender vendedor (REJECTED) esconde seus anúncios da vitrine.

## Exigências legais refletidas
Dados do fornecedor e preço total públicos; trilha de auditoria; provas privadas;
suspensão pelo admin; declaração de originalidade registrada. Termos de uso, política
de privacidade, LGPD/encarregado, NFS-e da comissão e conta Asaas ficam com o usuário
(advogado/contador) antes de ativar pagamentos reais.
