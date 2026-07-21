import { Pool } from 'pg';
import fs from 'fs';

const connectionString = process.env.DIRECT_URL || process.env.DATABASE_URL || 'postgresql://postgres.ciuhnizodmmxbagtlxrj:*ryPXb&@S.pz2HP@aws-0-ap-southeast-2.pooler.supabase.com:5432/postgres';

const pool = new Pool({ connectionString });

async function run() {
  const sql = fs.readFileSync('supabase/migrations/008_update_trigger_b2b.sql', 'utf8');
  try {
    await pool.query(sql);
    console.log('Trigger applied successfully');
  } catch (err) {
    console.error('Error applying trigger', err);
  } finally {
    await pool.end();
  }
}

run();
