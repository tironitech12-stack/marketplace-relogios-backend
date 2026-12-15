-- O Supabase expõe o schema "public" pela Data API (PostgREST) com as chaves anon/authenticated.
-- Com RLS ligado e sem nenhuma policy, essas chaves não leem nem escrevem nada.
-- A API NestJS conecta como "postgres" (dono das tabelas) e não é afetada.
ALTER TABLE "User" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SellerProfile" ENABLE ROW LEVEL SECURITY;
