# Marketplace de Relógios — Backend

API em NestJS + TypeScript com Postgres (Supabase) via Prisma. Esta primeira etapa entrega cadastro/login com papéis (cliente, vendedor, admin) e a aprovação de vendedores pelo admin.

## Como rodar

1. Instale as dependências: `npm install` (já gera o cliente do Prisma).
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

## Rotas

| Método | Rota | Quem acessa | O que faz |
|---|---|---|---|
| GET | `/health` | público | Verifica se a API está no ar |
| POST | `/auth/register` | público | Cria conta de cliente ou de vendedor (`role`: `CUSTOMER` ou `SELLER`; vendedor envia também `seller`: `storeName`, `document`, `description`) |
| POST | `/auth/login` | público | Devolve `accessToken` (JWT) e o usuário |
| GET | `/auth/me` | logado | Dados do usuário logado |
| GET | `/sellers/me` | vendedor | Dados e status da própria loja (`PENDING`, `APPROVED`, `REJECTED`) |
| GET | `/admin/sellers?status=` | admin | Lista vendedores por status (padrão `PENDING`) |
| POST | `/admin/sellers/:id/approve` | admin | Aprova o vendedor |
| POST | `/admin/sellers/:id/reject` | admin | Rejeita o vendedor; corpo `{ "reason": "..." }` |

Autenticação: envie `Authorization: Bearer <accessToken>`.

## Regras

- Ninguém vira admin pela API; o admin vem do seed.
- Vendedor nasce `PENDING`. A trava `ApprovedSellerGuard` (`src/sellers`) deve proteger as rotas de anúncio dos próximos planos.
- Admin pode rejeitar (suspender) um vendedor já aprovado e reaprovar um rejeitado.

## Testes

- `npm test`: testes unitários.
- `npm run test:e2e`: testes de ponta a ponta (usam um banco falso em memória, não tocam o Supabase).
- `npm run build`: compila o projeto.

## Próximos passos

Catálogo (relógios e pulseiras com aprovação de anúncios), sacola, pedidos e pagamentos com Asaas. Veja `docs/superpowers/`.
