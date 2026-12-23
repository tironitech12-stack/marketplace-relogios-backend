# Marketplace de Relógios — Backend

API em NestJS + TypeScript com Postgres (Supabase) via Prisma. Esta primeira etapa entrega cadastro/login com papéis (cliente, vendedor, admin) e a aprovação de vendedores pelo admin.

## Como rodar

1. Instale as dependências: `npm install` (já gera o cliente do Prisma).
   Use Node.js 22.18 ou superior. O Prisma 7 lê `DIRECT_URL` em `prisma.config.ts` para comandos de migração e usa `DATABASE_URL` no adaptador PostgreSQL da API.
2. Copie `.env.example` para `.env` e preencha:
   - `DATABASE_URL` e `DIRECT_URL`: no painel do Supabase, **Connect → ORMs → Prisma**. Troque `[YOUR-PASSWORD]` pela senha do banco.
   - `JWT_SECRET`: um texto longo e aleatório (mínimo 16 caracteres).
   - `CORS_ORIGINS`: endereços do frontend, separados por vírgula (ex.: `http://localhost:5173`).
   - `ADMIN_EMAIL` e `ADMIN_PASSWORD`: usados só para criar o primeiro admin.
3. Crie as tabelas aplicando as migrações já commitadas: `npx prisma migrate deploy` (em desenvolvimento, `npm run prisma:migrate` faz o mesmo e avisa se o schema divergir). A migração `enable_rls` liga a segurança por linha do Supabase para que a chave pública (anon) não acesse as tabelas. Ao criar tabelas novas, ligue o RLS nelas também.
4. Crie o primeiro admin: `npm run seed`.
5. Suba a API: `npm run start:dev` (porta 3000 por padrão).

Em produção use `npx prisma migrate deploy` e coloque a API atrás de um proxy confiável (o limite de tentativas de login é por IP).

Nunca envie o `.env` para o GitHub (já está no `.gitignore`).

## Fotos (Supabase Storage)

1. No `.env` **local** (nunca no chat nem no Git), preencha `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` (Supabase → Project Settings → API).
2. Rode `npm run storage:setup`: cria o bucket público `listing-public` (vitrine) e o privado `listing-proof` (provas de originalidade). Pode rodar mais de uma vez.
3. Sem essas variáveis a API sobe normalmente, mas as rotas de foto respondem 503.

### Avisos por e-mail

O banco cria um aviso de forma atômica quando um pedido é pago, enviado ou tem o rastreio corrigido, e quando uma devolução é aprovada ou recusada. Um processo em segundo plano envia os avisos via Resend, grava o resultado e tenta novamente em caso de falha. Repetições do mesmo evento não criam outra linha. Os e-mails contêm um link para `/pedidos`, sem dados de cartão ou endereço.

O envio permanece desligado até configurar **todos** os valores abaixo no backend (Render):

- `RESEND_API_KEY`: chave com permissão de envio, criada no Resend. Não a coloque no Git ou no chat.
- `EMAIL_FROM`: remetente de um domínio da empresa já verificado no Resend, por exemplo `DialHarbor <pedidos@seudominio.com.br>`.
- `EMAIL_NOTIFICATIONS_START_AT`: instante de ativação em UTC, por exemplo `2026-12-22T18:00:00Z`. Eventos anteriores a esse instante não são enviados.

`APP_PUBLIC_URL` deve apontar para o site público para que o link dos e-mails funcione. A API continua operando normalmente sem as variáveis de e-mail.

## Rotas

| Método | Rota | Quem acessa | O que faz |
|---|---|---|---|
| GET | `/health` | público | Verifica se a API está no ar |
| POST | `/auth/register` | público | Cria conta de cliente ou de vendedor (`role`: `CUSTOMER` ou `SELLER`; vendedor envia também `seller`: `storeName`, `document`, `description`) |
| POST | `/auth/login` | público | Devolve `accessToken` (JWT) e o usuário |
| GET | `/auth/me` | logado | Dados do usuário logado |
| GET | `/sellers/me` | vendedor | Dados e status da própria loja (`PENDING`, `APPROVED`, `REJECTED`) |
| PUT | `/sellers/me/contact` | vendedor | Salva telefone e endereço da loja (`phone`, `zipCode`, `street`, `streetNumber`, `complement?`, `district`, `city`, `state`) |
| GET | `/admin/sellers?status=` | admin | Lista vendedores por status (padrão `PENDING`) |
| POST | `/admin/sellers/:id/approve` | admin | Aprova o vendedor |
| POST | `/admin/sellers/:id/reject` | admin | Rejeita o vendedor; corpo `{ "reason": "..." }` |
| GET | `/listings` | público | Vitrine: filtros `q`, `kind`, `brand`, `category`, `condition`, `minPrice`, `maxPrice` (centavos), `sort` (`newest`, `price_asc`, `price_desc`), `page`, `pageSize` (máx. 50) |
| GET | `/listings/:slug` | público | Detalhe do anúncio ativo (com loja e preço total) |
| POST/GET | `/seller/listings` | vendedor aprovado | Cria / lista os próprios anúncios |
| GET/PATCH/DELETE | `/seller/listings/:id` | vendedor aprovado | Vê, edita (volta a rascunho) ou exclui (só rascunho/rejeitado) |
| POST | `/seller/listings/:id/photos/upload-url` | vendedor aprovado | Pede um link de envio direto ao Storage: `{ purpose: PUBLIC\|PROOF, contentType: image/jpeg\|png\|webp }`. Devolve `storageKey`, `uploadUrl`, `token`, `maxBytes` (5 MB). O navegador envia o arquivo para `uploadUrl` |
| POST/DELETE | `/seller/listings/:id/photos[/:photoId]` | vendedor aprovado | Registra (depois do envio) / remove foto: `{ storageKey, purpose }`. A API confere se o arquivo existe, é JPEG/PNG/WebP e tem até 5 MB. Toda foto volta com `url` (pública, ou assinada por 60 s para prova, só para o dono e o admin) |
| POST | `/seller/listings/:id/submit` | vendedor aprovado | Envia para análise (devolve a lista de pendências se faltar algo) |
| GET | `/admin/listings?status=` | admin | Fila de anúncios (padrão `IN_REVIEW`) |
| GET | `/admin/listings/:id` | admin | Detalhe com série, chave da nota, fotos de prova e histórico |
| POST | `/admin/listings/:id/approve` \| `reject` \| `suspend` \| `reinstate` | admin | Decide o anúncio (`reject` e `suspend` exigem `{ "reason": "..." }`) |
| GET/POST/DELETE | `/cart`, `/cart/items`, `/cart/items/:listingId` | cliente | Carrinho agrupado por loja (`POST /cart/items {listingId, quantity}`, `PATCH`/`DELETE` por item, `DELETE /cart` limpa) |
| POST | `/orders` | cliente | Fecha o carrinho: um pedido por loja, estoque reservado por 30 min. Corpo: `recipientName`, `phone`, `zipCode`, `street`, `streetNumber`, `complement?`, `district`, `city`, `state` |
| GET | `/orders`, `/orders/:id` | cliente | Lista / detalha os próprios pedidos |
| POST | `/orders/:id/cancel` | cliente | Cancela pedido que ainda aguarda pagamento (estoque volta) |
| POST | `/orders/:id/confirm-delivery` | cliente | Confirma o recebimento; repasse liberado 7 dias depois |
| GET | `/seller/orders`, `/seller/orders/:id` | vendedor aprovado | Pedidos da loja (endereço do comprador só após o pagamento) |
| POST | `/seller/orders/:id/ship` | vendedor aprovado | Marca como enviado: `{ trackingCode, invoiceKey? }` (loja com CNPJ **exige** a chave da NF-e da venda) |
| GET | `/admin/orders?status=`, `/admin/orders/:id` | admin | Acompanha todos os pedidos, com comprador e loja |

Autenticação: envie `Authorization: Bearer <accessToken>`.

## Regras

- Ninguém vira admin pela API; o admin vem do seed.
- Vendedor nasce `PENDING`. A trava `ApprovedSellerGuard` (`src/sellers`) deve proteger as rotas de anúncio dos próximos planos.
- Admin pode rejeitar (suspender) um vendedor já aprovado e reaprovar um rejeitado.

### Catálogo e originalidade
- Anúncio: `DRAFT` → `IN_REVIEW` → `ACTIVE` ou `REJECTED` (motivo). Editar um anúncio ativo volta para `DRAFT`.
- Para enviar: declaração de originalidade, ≥ 3 fotos de **prova** (privadas) e ≥ 1 foto pública. Relógio exige nº de série; item **novo** exige chave da NF-e de compra (44 dígitos, dígito verificador conferido). Usado pode seguir sem nota.
- Selo `verifiedOriginal` só quando o admin aprova **e** há comprovante (chave de nota ou papéis declarados).
- A vitrine só mostra anúncios ativos, com estoque, de loja aprovada. Série, chave da nota e fotos de prova nunca saem em rotas públicas. CPF do vendedor é mascarado; CNPJ aparece inteiro.
- Para enviar anúncio a loja precisa ter telefone e endereço completos. Na vitrine, loja com CNPJ mostra telefone e endereço; com CPF mostra só cidade e UF.
- Valores em centavos. O upload é direto ao Supabase Storage por URL assinada. A API verifica e registra o arquivo.
- Ao excluir uma foto ou um anúncio, a API tenta remover os arquivos registrados após a exclusão no banco. Falhas de limpeza são registradas nos logs e exigem limpeza posterior. Uploads nunca registrados também podem ficar órfãos.

### Carrinho e pedidos
- Estados: `PENDING_PAYMENT` → `PAID` → `SHIPPED` → `DELIVERED`; `PENDING_PAYMENT` → `CANCELLED` (cliente ou expiração).
- Checkout é tudo ou nada: baixa de estoque condicional dentro de uma transação; se qualquer item falhar, nada é baixado e o carrinho fica intacto. Reserva de 30 min; uma rotina por minuto cancela pedidos vencidos e devolve o estoque.
- Comissão (`COMMISSION_BPS`, padrão 1200 = 12%) é sobre os produtos, sem frete, e fica registrada no pedido. `sellerNetCents` = total − comissão.
- A confirmação de pagamento é processada pelo webhook autenticado do Asaas; não há rota pública para marcar pedidos como pagos manualmente.

### Frete por CEP

- Cada vendedor aprovado cadastra faixas em `GET/POST/DELETE /seller/shipping-zones`, com CEP inicial/final, valor em centavos e prazo mínimo/máximo em dias úteis após o envio. Faixas da mesma loja não podem se sobrepor.
- O comprador consulta `POST /shipping/quote` com seu CEP. A resposta traz preço e prazo por loja. Se uma loja tiver faixas, CEPs fora delas ficam indisponíveis para compra; sem faixas, vale o frete fixo dos anúncios e o prazo fica a confirmar.
- O checkout envia `shippingQuoteCents` e `expectedTotalCents`; a API recalcula ambos antes de criar a cobrança. O pedido guarda o frete e o prazo cotados. A entrega e o rastreio continuam sob responsabilidade do vendedor.

### Ocorrências de entrega

- Após o envio e antes da confirmação do recebimento, o comprador pode abrir uma ocorrência vinculada ao pedido em `POST /buyer/delivery-issues/orders/:orderId`. Há uma ocorrência por pedido, com histórico de mensagens.
- Comprador e vendedor acompanham apenas seus próprios pedidos por `GET /buyer/delivery-issues` e `GET /seller/delivery-issues`. Ambos podem responder; o admin vê todos em `GET /admin/delivery-issues`, responde e registra a conclusão em `POST /admin/delivery-issues/:id/resolve`.
- O comprador pode reabrir uma ocorrência encerrada com uma nova mensagem. Enquanto ela estiver aberta, o repasse ao vendedor fica bloqueado para conferência. Este fluxo não cria devolução nem estorno automaticamente.

## Testes

## Conciliação e repasses manuais

- A API registra o valor bruto, a comissão e o valor líquido do vendedor por pedido. O painel financeiro do admin consulta o Asaas antes de liberar um repasse: a cobrança deve corresponder à sessão e ao valor do pedido, estar `RECEIVED`, sem estorno ou contestação.
- O repasse só fica disponível após a entrega confirmada e sete dias de retenção, desde que não haja devolução em andamento. Um pagamento `CONFIRMED` no Asaas ainda não significa saldo disponível.
- A transferência é feita **manualmente fora do sistema**. Depois de efetuá-la, o admin informa sua referência no painel. O registro guarda pedido, valor líquido, cobrança Asaas, horário da conferência e admin responsável. Uma segunda referência para o mesmo pedido é recusada.
- O vendedor acompanha a situação do repasse em seu painel. Devoluções ou revisões posteriores aparecem como exceção para conferência da equipe; o registro não aciona transferência ou estorno automaticamente.
- As rotas são `GET /admin/finance`, `GET /admin/finance/orders/:id/reconcile`, `POST /admin/finance/orders/:id/payout` e `GET /seller/finance`. Exigem autenticação e o papel correspondente.
- O vendedor cadastra uma chave Pix ou conta bancária em `GET/PUT /seller/finance/destination`. O documento do titular precisa corresponder ao documento da loja. Toda alteração volta o destino para `PENDING`.
- O admin revisa os destinos em `GET /admin/finance/destinations` e decide por `POST /admin/finance/destinations/:id/verify` ou `/reject`. A decisão exige a versão atual do cadastro, impedindo aprovar dados alterados durante a conferência.
- O registro manual do repasse exige destino `VERIFIED` e sua versão atual. Salva uma cópia do destino usado e aceita um link HTTPS de comprovante. O sistema não consulta o titular da chave Pix no Asaas, nem executa transferência: a equipe precisa conferir o destinatário e a conclusão fora da DialHarbor antes de registrar a referência.


- `npm test`: testes unitários.
- `npm run test:e2e`: testes de ponta a ponta (usam um banco falso em memória, não tocam o Supabase).
- `npm run build`: compila o projeto.

## Próximos passos

Integrar o frontend AUREL com a API e validar o fluxo de fotos no Supabase real. A integração com Asaas permanece adiada. Veja `docs/superpowers/`.
