import { Pool } from 'pg';
const pool = new Pool({ connectionString: process.env.DIRECT_URL || process.env.DATABASE_URL || 'postgresql://postgres.ciuhnizodmmxbagtlxrj:*ryPXb&@S.pz2HP@aws-0-ap-southeast-2.pooler.supabase.com:5432/postgres' });
async function run() {
  const { rows } = await pool.query("SELECT * FROM profiles WHERE role IN ('super_admin', 'solutions_admin')");
  console.log(rows);
  await pool.end();
}
run();
