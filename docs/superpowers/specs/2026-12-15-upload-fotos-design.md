# Upload de fotos (Supabase Storage) — Design

Data: 2026-12-15 · Status: aprovado no chat ("pode sim")

## Intenção
Sem upload real nenhum anúncio chega à análise. O navegador envia o arquivo direto ao Supabase Storage por URL assinada; a API só autoriza, confere e registra.

## Decisões
- Dois buckets: `listing-public` (leitura pública, fotos da vitrine) e `listing-proof` (privado, provas de originalidade).
- `POST /seller/listings/:id/photos/upload-url {purpose, contentType}` → chave `<listingId>/<uuid>.<ext>`, URL e token de envio. Só JPEG/PNG/WebP, até 5 MB (também imposto no bucket).
- `POST /seller/listings/:id/photos` (já existia) passa a conferir no Storage que o arquivo existe, tem tipo e tamanho válidos; arquivo inválido é apagado. Chave duplicada → 409.
- Leitura: fotos públicas ganham `url` pública; fotos de prova ganham `url` assinada de 60 s (só vendedor dono e admin as recebem). Feito por um interceptor aplicado às rotas de vendedor, admin, vitrine e carrinho.
- `StorageService` abstrato com implementação Supabase (`@supabase/supabase-js`, chave de serviço só no servidor) e versão falsa nos testes. Sem `SUPABASE_URL`/`SUPABASE_SERVICE_ROLE_KEY` as rotas de foto respondem 503.
- `npm run storage:setup` cria os buckets (idempotente) com limite de tamanho e tipos permitidos.

## Fora do escopo
Redimensionar/otimizar imagens, antivírus, CDN própria, limpeza de arquivos órfãos nunca registrados.
