-- Mesmo critério das migrações anteriores: RLS ligado e sem policies bloqueia as chaves
-- anon/authenticated da Data API do Supabase; a API NestJS (dono das tabelas) não é afetada.
ALTER TABLE "CartItem" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Order" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "OrderItem" ENABLE ROW LEVEL SECURITY;
