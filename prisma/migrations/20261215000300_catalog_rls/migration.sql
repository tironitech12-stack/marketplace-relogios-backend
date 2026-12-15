-- Mesmo critério da migração enable_rls: RLS ligado e sem policies bloqueia as chaves
-- anon/authenticated da Data API do Supabase; a API NestJS (dono das tabelas) não é afetada.
ALTER TABLE "Listing" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "WatchSpec" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "StrapSpec" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ListingPhoto" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ListingReviewLog" ENABLE ROW LEVEL SECURITY;
