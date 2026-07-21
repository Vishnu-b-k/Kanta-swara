import { Pool } from 'pg';

const connectionString = process.env.DIRECT_URL || process.env.DATABASE_URL || 'postgresql://postgres.ciuhnizodmmxbagtlxrj:*ryPXb&@S.pz2HP@aws-0-ap-southeast-2.pooler.supabase.com:5432/postgres';

const pool = new Pool({ connectionString });

const sql = `
ALTER TABLE public.organizations 
ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'pending_approval',
ADD COLUMN IF NOT EXISTS approval_status TEXT DEFAULT 'pending',
ADD COLUMN IF NOT EXISTS approved_by TEXT,
ADD COLUMN IF NOT EXISTS approved_at TIMESTAMP(3),
ADD COLUMN IF NOT EXISTS rejected_at TIMESTAMP(3),
ADD COLUMN IF NOT EXISTS rejection_reason TEXT,
ADD COLUMN IF NOT EXISTS review_notes TEXT,
ADD COLUMN IF NOT EXISTS reviewer_id TEXT,
ADD COLUMN IF NOT EXISTS activation_date TIMESTAMP(3);

-- Update existing organizations to approved to avoid locking out existing users immediately if they were active
UPDATE public.organizations SET status = 'approved', approval_status = 'approved' WHERE is_active = true;
`;

async function run() {
  try {
    await pool.query(sql);
    console.log('Database migration for Organization schema applied successfully');
  } catch (err) {
    console.error('Error applying migration', err);
  } finally {
    await pool.end();
  }
}

run();
