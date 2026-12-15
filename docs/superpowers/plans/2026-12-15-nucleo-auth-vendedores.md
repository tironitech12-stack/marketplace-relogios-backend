# Núcleo: base, autenticação e aprovação de vendedores — Plano de implementação

> **Para agentes:** SUB-SKILL OBRIGATÓRIA: use superpowers:subagent-driven-development ou superpowers:executing-plans para executar este plano tarefa a tarefa. Os passos usam checkbox (`- [ ]`).

**Objetivo:** Entregar a base NestJS conectada ao Postgres do Supabase, cadastro/login com papéis (CUSTOMER, SELLER, ADMIN) e o fluxo em que o admin aprova ou rejeita vendedores.

**Arquitetura:** Monólito modular NestJS. Prisma como ORM sobre o Postgres do Supabase. JWT próprio (access token). Papéis aplicados por guards. Este plano é o primeiro; catálogo, sacola, pedidos e Asaas ficam em planos seguintes.

**Stack:** Node 22, TypeScript, NestJS 11, Prisma, `@nestjs/jwt`, `@nestjs/config`, `bcrypt`, `class-validator`, Jest + supertest.

**Spec:** `docs/superpowers/specs/2026-12-15-backend-marketplace-design.md`

## Restrições globais
- Vendedor: status `PENDING` → `APPROVED` | `REJECTED` (com motivo).
- Papéis: `CUSTOMER`, `SELLER`, `ADMIN`. Primeiro admin criado por seed.
- Mensagens de erro e textos da API em português.
- Senhas nunca saem em respostas nem logs.
- Frontend em Vite/React consome a API: habilitar CORS por variável `CORS_ORIGINS`.

## Foco de revisão
- Cadastro com e-mail já existente (mudando maiúsculas/minúsculas) → 409.
- Cadastro tentando `role: "ADMIN"` → 400; ninguém vira admin pela API.
- Vendedor `PENDING` ou `REJECTED` em rota de vendedor aprovado → 403.
- Token expirado, malformado ou de usuário removido → 401.
- Aprovar vendedor já aprovado → 409; rejeitar sem motivo → 400.

---

### Tarefa 1: Base do projeto e health check

**Arquivos:**
- Criar: projeto Nest na raiz (`nest new` equivalente: `src/main.ts`, `src/app.module.ts`, `package.json`, `tsconfig*.json`), `.env.example`, `.gitignore`
- Criar: `src/config/env.validation.ts`, `src/health/health.controller.ts`
- Teste: `test/health.e2e-spec.ts`

**Interfaces:**
- Produz: variáveis `DATABASE_URL`, `JWT_SECRET`, `JWT_EXPIRES_IN` (padrão `1d`), `CORS_ORIGINS`, `PORT` validadas na subida; `GET /health` → `{ status: 'ok' }`.

- [ ] **Passo 1:** Teste e2e `GET /health` retorna 200 e `{ status: 'ok' }`; teste de que `validateEnv({})` lança erro citando `JWT_SECRET`.
- [ ] **Passo 2:** Rodar `npm run test:e2e` e ver falhar.
- [ ] **Passo 3:** Criar o projeto com a CLI do Nest, `validateEnv(config: Record<string, unknown>): EnvVars` com class-validator, `HealthController`, CORS e `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true })` em `main.ts`.
- [ ] **Passo 4:** Rodar `npm run test:e2e`; deve passar.
- [ ] **Passo 5:** Commit `chore: base nestjs com health check`.

### Tarefa 2: Prisma e modelo de dados

**Arquivos:**
- Criar: `prisma/schema.prisma`, `src/prisma/prisma.module.ts`, `src/prisma/prisma.service.ts`
- Teste: `src/prisma/prisma.service.spec.ts`

**Interfaces:**
- Produz: `PrismaService extends PrismaClient` (global), enums `Role { CUSTOMER SELLER ADMIN }`, `SellerStatus { PENDING APPROVED REJECTED }`; modelos `User { id uuid, email unique, passwordHash, name, role, createdAt }` e `SellerProfile { id, userId unique, storeName, document (CPF/CNPJ), description, status, rejectionReason?, reviewedAt?, createdAt }`.

- [ ] **Passo 1:** Teste: `PrismaService.onModuleInit` chama `$connect` (mock) e `onModuleDestroy` chama `$disconnect`.
- [ ] **Passo 2:** Ver falhar.
- [ ] **Passo 3:** Escrever o schema, módulo global e serviço. `DATABASE_URL` aponta para o pooler do Supabase; `DIRECT_URL` para migrações.
- [ ] **Passo 4:** `npx prisma migrate dev --name init` contra o Supabase; teste deve passar.
- [ ] **Passo 5:** Commit `feat: modelo de dados de usuários e vendedores`.

### Tarefa 3: Autenticação e papéis

**Arquivos:**
- Criar: `src/auth/{auth.module,auth.service,auth.controller,jwt.strategy}.ts`, `src/auth/dto/{register.dto,login.dto}.ts`, `src/auth/{roles.decorator,roles.guard,jwt-auth.guard}.ts`
- Teste: `src/auth/auth.service.spec.ts`, `test/auth.e2e-spec.ts`

**Interfaces:**
- Produz: `AuthService.register(dto: RegisterDto): Promise<AuthResult>`, `AuthService.login(dto: LoginDto): Promise<AuthResult>` com `AuthResult = { accessToken: string; user: { id; name; email; role } }`.
- `RegisterDto { name; email; password (mín. 8); role: 'CUSTOMER' | 'SELLER'; seller?: { storeName; document; description } }` (`seller` obrigatório quando `role = SELLER`).
- `@Roles(...roles: Role[])`, `JwtAuthGuard`, `RolesGuard`; `request.user = { id, role }`.
- Rotas: `POST /auth/register`, `POST /auth/login`, `GET /auth/me`.

- [ ] **Passo 1:** Testes do serviço: e-mail é guardado em minúsculas; senha guardada como hash bcrypt (≠ texto puro); e-mail repetido com outra caixa → `ConflictException`; `role: 'ADMIN'` rejeitado pelo DTO; login com senha errada → `UnauthorizedException`; resposta nunca contém `passwordHash`; cadastro SELLER cria `SellerProfile` com `status = PENDING`; SELLER sem `seller` → 400.
- [ ] **Passo 2:** e2e: `GET /auth/me` sem token → 401; com token inválido ou expirado → 401; com token válido → 200.
- [ ] **Passo 3:** Rodar e ver falhar.
- [ ] **Passo 4:** Implementar com bcrypt (custo 10) e `JwtStrategy` que carrega o usuário e retorna 401 se não existir mais.
- [ ] **Passo 5:** Rodar testes; devem passar.
- [ ] **Passo 6:** Commit `feat: cadastro, login e papéis`.

### Tarefa 4: Área do vendedor e guard de vendedor aprovado

**Arquivos:**
- Criar: `src/sellers/{sellers.module,sellers.service,sellers.controller}.ts`, `src/sellers/approved-seller.guard.ts`
- Teste: `src/sellers/sellers.service.spec.ts`, `test/sellers.e2e-spec.ts`

**Interfaces:**
- Consome: `JwtAuthGuard`, `RolesGuard`, `@Roles` (Tarefa 3).
- Produz: `GET /sellers/me` → `{ storeName, document, description, status, rejectionReason }`; `ApprovedSellerGuard` (403 "Sua loja ainda não foi aprovada" se `status ≠ APPROVED`), a ser usado nas rotas de anúncio dos planos seguintes.

- [ ] **Passo 1:** Testes: vendedor PENDING e REJECTED veem o próprio status em `/sellers/me`; cliente em `/sellers/me` → 403; `ApprovedSellerGuard` libera só `APPROVED`.
- [ ] **Passo 2:** Ver falhar.
- [ ] **Passo 3:** Implementar serviço, controller e guard.
- [ ] **Passo 4:** Ver passar.
- [ ] **Passo 5:** Commit `feat: área do vendedor com guard de aprovação`.

### Tarefa 5: Aprovação de vendedores pelo admin

**Arquivos:**
- Criar: `src/admin/{admin.module,admin-sellers.service,admin-sellers.controller}.ts`, `src/admin/dto/reject-seller.dto.ts`
- Teste: `src/admin/admin-sellers.service.spec.ts`, `test/admin-sellers.e2e-spec.ts`

**Interfaces:**
- Produz (todas só `ADMIN`): `GET /admin/sellers?status=PENDING|APPROVED|REJECTED` (padrão `PENDING`), `POST /admin/sellers/:id/approve`, `POST /admin/sellers/:id/reject` com `{ reason: string }`.
- `AdminSellersService.approve(id)`, `.reject(id, reason)`: gravam `status`, `reviewedAt` e `rejectionReason`.

- [ ] **Passo 1:** Testes: lista filtra por status; aprovar PENDING → APPROVED; aprovar já aprovado → 409; rejeitar sem `reason` (vazio ou só espaços) → 400; rejeitar guarda o motivo; id inexistente → 404; token de CUSTOMER/SELLER nessas rotas → 403.
- [ ] **Passo 2:** Ver falhar.
- [ ] **Passo 3:** Implementar. Reaprovar um vendedor REJECTED é permitido (volta a APPROVED, limpa o motivo).
- [ ] **Passo 4:** Ver passar.
- [ ] **Passo 5:** Commit `feat: admin aprova e rejeita vendedores`.

### Tarefa 6: Seed do admin e documentação

**Arquivos:**
- Criar: `prisma/seed.ts`, `README.md`; Modificar: `package.json` (`prisma.seed`), `.env.example` (`ADMIN_EMAIL`, `ADMIN_PASSWORD`)
- Teste: `prisma/seed.spec.ts`

**Interfaces:**
- Produz: `seedAdmin(prisma: PrismaClient, email: string, password: string): Promise<void>`, idempotente (rodar duas vezes não duplica nem troca a senha).

- [ ] **Passo 1:** Teste: duas chamadas deixam exatamente um usuário `ADMIN`; sem `ADMIN_EMAIL`/`ADMIN_PASSWORD` o seed falha com mensagem clara.
- [ ] **Passo 2:** Ver falhar, implementar, ver passar.
- [ ] **Passo 3:** README com como rodar, variáveis de ambiente, ligação com o Supabase e as rotas deste plano.
- [ ] **Passo 4:** `npm test && npm run test:e2e && npm run build` limpos.
- [ ] **Passo 5:** Commit `chore: seed do admin e README`.
