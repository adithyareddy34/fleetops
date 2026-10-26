import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { db, pool } from './client.js';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export async function runMigrations() {
  console.log('🔄 Running database migrations...');
  const migrationsFolder = path.resolve(__dirname, '../../drizzle');
  
  await migrate(db, { migrationsFolder });
  console.log('✅ Base migrations applied successfully.');

  // Apply custom PostgreSQL exclusion constraint for concurrency protection
  console.log('🔒 Applying GiST exclusion constraint for double-booking prevention...');
  await pool.query(`CREATE EXTENSION IF NOT EXISTS btree_gist;`);
  
  await pool.query(`
    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'no_overlapping_equipment_allocations'
      ) THEN
        ALTER TABLE equipment_allocations
        ADD CONSTRAINT no_overlapping_equipment_allocations
        EXCLUDE USING gist (
          equipment_id WITH =,
          tstzrange(start_date, end_date) WITH &&
        );
      END IF;
    END $$;
  `);
  console.log('✅ Exclusion constraints verified.');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runMigrations()
    .then(() => {
      console.log('🚀 Migrations finished.');
      process.exit(0);
    })
    .catch((err) => {
      console.error('❌ Migration failed:', err);
      process.exit(1);
    });
}
