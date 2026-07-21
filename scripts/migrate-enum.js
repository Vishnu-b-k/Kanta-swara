import { Pool } from 'pg';
const pool = new Pool({ connectionString: process.env.DIRECT_URL || process.env.DATABASE_URL || 'postgresql://postgres.ciuhnizodmmxbagtlxrj:*ryPXb&@S.pz2HP@aws-0-ap-southeast-2.pooler.supabase.com:5432/postgres' });
async function run() {
  try {
    await pool.query("ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'solutions_admin'");
    console.log('Enum updated');
  } catch(e) { console.error(e); }
  await pool.end();
}
run();
