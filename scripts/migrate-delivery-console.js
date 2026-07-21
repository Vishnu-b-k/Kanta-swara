import { Pool } from 'pg';

const connectionString = process.env.DIRECT_URL || process.env.DATABASE_URL || 'postgresql://postgres.ciuhnizodmmxbagtlxrj:*ryPXb&@S.pz2HP@aws-0-ap-southeast-2.pooler.supabase.com:5432/postgres';

const pool = new Pool({ connectionString });

const sql = `
-- Create delivery console tables

CREATE TABLE IF NOT EXISTS public.agent_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id TEXT NOT NULL,
  domain TEXT NOT NULL,
  priority TEXT DEFAULT 'medium',
  status TEXT DEFAULT 'pending_review',
  requirements JSONB DEFAULT '{}'::jsonb,
  assigned_to TEXT,
  created_at TIMESTAMP(3) DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_agent_req_org ON public.agent_requests(organization_id);
CREATE INDEX IF NOT EXISTS idx_agent_req_status ON public.agent_requests(status);

CREATE TABLE IF NOT EXISTS public.agent_projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id TEXT UNIQUE NOT NULL,
  organization_id TEXT NOT NULL,
  assigned_to TEXT,
  status TEXT DEFAULT 'in_development',
  completion_pct INTEGER DEFAULT 0,
  milestones JSONB DEFAULT '[]'::jsonb,
  created_at TIMESTAMP(3) DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_agent_proj_org ON public.agent_projects(organization_id);
CREATE INDEX IF NOT EXISTS idx_agent_proj_status ON public.agent_projects(status);

CREATE TABLE IF NOT EXISTS public.agent_configurations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id TEXT NOT NULL,
  name TEXT NOT NULL,
  purpose TEXT NOT NULL,
  version INTEGER DEFAULT 1,
  prompt_id TEXT,
  workflow_id TEXT,
  voice_id TEXT,
  knowledge_id TEXT
);
CREATE INDEX IF NOT EXISTS idx_agent_config_proj ON public.agent_configurations(project_id);

CREATE TABLE IF NOT EXISTS public.prompt_configurations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  system_prompt TEXT NOT NULL,
  greeting_prompt TEXT NOT NULL,
  fallback_prompt TEXT NOT NULL,
  variables JSONB DEFAULT '{}'::jsonb,
  version INTEGER DEFAULT 1
);

CREATE TABLE IF NOT EXISTS public.workflow_configurations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  decision_nodes JSONB DEFAULT '[]'::jsonb,
  integrations JSONB DEFAULT '[]'::jsonb,
  version INTEGER DEFAULT 1
);

CREATE TABLE IF NOT EXISTS public.voice_configurations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  language TEXT NOT NULL,
  accent TEXT NOT NULL,
  tone TEXT NOT NULL,
  speed DOUBLE PRECISION DEFAULT 1.0
);

CREATE TABLE IF NOT EXISTS public.knowledge_configurations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sources JSONB DEFAULT '[]'::jsonb,
  index_status TEXT DEFAULT 'pending'
);

CREATE TABLE IF NOT EXISTS public.qa_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id TEXT NOT NULL,
  reviewer_id TEXT NOT NULL,
  status TEXT NOT NULL,
  checklist JSONB DEFAULT '{}'::jsonb,
  notes TEXT,
  created_at TIMESTAMP(3) DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_qa_reviews_proj ON public.qa_reviews(project_id);

CREATE TABLE IF NOT EXISTS public.deployments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  environment TEXT NOT NULL,
  deployed_by TEXT NOT NULL,
  status TEXT NOT NULL,
  deployed_at TIMESTAMP(3) DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_deployments_proj_env ON public.deployments(project_id, environment);

CREATE TABLE IF NOT EXISTS public.agent_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id TEXT NOT NULL,
  deployment_id TEXT NOT NULL,
  assigned_at TIMESTAMP(3) DEFAULT now(),
  status TEXT DEFAULT 'active'
);
CREATE INDEX IF NOT EXISTS idx_agent_assignments_org ON public.agent_assignments(organization_id);

CREATE TABLE IF NOT EXISTS public.change_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id TEXT NOT NULL,
  assignment_id TEXT NOT NULL,
  category TEXT NOT NULL,
  priority TEXT DEFAULT 'medium',
  status TEXT DEFAULT 'pending',
  details TEXT NOT NULL,
  created_at TIMESTAMP(3) DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_change_requests_org ON public.change_requests(organization_id);
CREATE INDEX IF NOT EXISTS idx_change_requests_assignment ON public.change_requests(assignment_id);
`;

async function run() {
  try {
    await pool.query(sql);
    console.log('Database migration for Delivery Console applied successfully');
  } catch (err) {
    console.error('Error applying migration', err);
  } finally {
    await pool.end();
  }
}

run();
