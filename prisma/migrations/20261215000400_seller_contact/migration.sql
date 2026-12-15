-- Contato da loja (identificação do fornecedor). Colunas opcionais: lojas já existentes preenchem depois.
ALTER TABLE "SellerProfile"
  ADD COLUMN "phone" TEXT,
  ADD COLUMN "zipCode" TEXT,
  ADD COLUMN "street" TEXT,
  ADD COLUMN "streetNumber" TEXT,
  ADD COLUMN "complement" TEXT,
  ADD COLUMN "district" TEXT,
  ADD COLUMN "city" TEXT,
  ADD COLUMN "state" TEXT;
