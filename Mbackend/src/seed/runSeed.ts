import { closeDb, connectDb } from '../config/db.js';
import { ensureBaselineSeed } from './seedData.js';

async function main() {
  await connectDb();
  await ensureBaselineSeed();
  await closeDb();
  console.log('[SEED] Done.');
}

main().catch((err) => {
  console.error('[SEED] Failed:', err);
  process.exit(1);
});
