import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error(
    'Preencha SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY no seu .env local antes de rodar este comando.',
  );
  process.exit(1);
}

const buckets = [
  { name: process.env.STORAGE_PUBLIC_BUCKET || 'listing-public', public: true },
  { name: process.env.STORAGE_PROOF_BUCKET || 'listing-proof', public: false },
];

async function main() {
  const supabase = createClient(url!, key!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  for (const b of buckets) {
    const options = {
      public: b.public,
      fileSizeLimit: 5 * 1024 * 1024,
      allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
    };
    const { error } = await supabase.storage.createBucket(b.name, options);
    if (!error) {
      console.log(
        `Bucket criado: ${b.name} (${b.public ? 'público' : 'privado'})`,
      );
      continue;
    }
    if (!/already exists|duplicate/i.test(error.message)) throw error;
    // Já existe: garante as mesmas regras sem apagar nada.
    const { error: upd } = await supabase.storage.updateBucket(b.name, options);
    if (upd) throw upd;
    console.log(`Bucket já existia, regras atualizadas: ${b.name}`);
  }
}

main().catch((e: Error) => {
  console.error(e.message);
  process.exitCode = 1;
});
