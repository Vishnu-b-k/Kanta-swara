import { createClient } from '@supabase/supabase-js';
import { readFileSync, existsSync } from 'fs';
import { resolve } from 'path';

// Read .env.local manually
const envPath = resolve(process.cwd(), '.env.local');
if (!existsSync(envPath)) {
  console.error('❌ Error: .env.local file is missing.');
  console.error('👉 Please copy .env.local.example to .env.local and fill in your actual values.');
  process.exit(1);
}

const envFile = readFileSync(envPath, 'utf-8');
const env = Object.fromEntries(
  envFile
    .split('\n')
    .filter(line => line && !line.startsWith('#') && line.includes('='))
    .map(line => {
      const [key, ...rest] = line.split('=');
      return [key.trim(), rest.join('=').trim()];
    })
);

const supabase = createClient(
  env.NEXT_PUBLIC_SUPABASE_URL,
  env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { autoRefreshToken: false, persistSession: false } }
);

async function main() {
  console.log('Seeding Billing Data via Supabase Client...');

  const plans = [
    {
      id: 'plan_free',
      name: 'Free',
      price_monthly: 0,
      max_agents: 1,
      included_minutes: 100,
      max_team_members: 1,
      storage_limit_gb: 1,
      api_rate_limit: 60,
      support_level: 'Community',
      overage_rate_per_min: 0.10,
      is_active: true,
      updated_at: new Date().toISOString()
    },
    {
      id: 'plan_pro',
      name: 'Pro',
      price_monthly: 299,
      max_agents: 5,
      included_minutes: 2000,
      max_team_members: 5,
      storage_limit_gb: 10,
      api_rate_limit: 300,
      support_level: 'Email & Chat',
      overage_rate_per_min: 0.08,
      is_active: true,
      updated_at: new Date().toISOString()
    },
    {
      id: 'plan_enterprise',
      name: 'Enterprise',
      price_monthly: 999,
      max_agents: 20,
      included_minutes: 10000,
      max_team_members: 20,
      storage_limit_gb: 100,
      api_rate_limit: 1000,
      support_level: '24/7 Dedicated',
      overage_rate_per_min: 0.05,
      is_active: true,
      updated_at: new Date().toISOString()
    }
  ];

  for (const plan of plans) {
    const { error } = await supabase.from('subscription_plans').upsert(plan, { onConflict: 'id' });
    if (error) console.error(`Error upserting plan ${plan.name}:`, error);
  }
  console.log('✅ Plans Seeded');

  const { data: orgs } = await supabase.from('organizations').select('*');
  
  for (const org of orgs) {
    let planId = 'plan_free';
    if (org.slug.includes('client')) planId = 'plan_pro';
    if (org.slug.includes('voice')) planId = 'plan_enterprise';

    const { error: subErr } = await supabase.from('organization_subscriptions').upsert({
      id: `sub_${org.id}`,
      organization_id: org.id,
      plan_id: planId,
      status: 'active',
      current_period_start: new Date().toISOString(),
      current_period_end: new Date(new Date().setMonth(new Date().getMonth() + 1)).toISOString(),
      renewal_date: new Date(new Date().setMonth(new Date().getMonth() + 1)).toISOString(),
      updated_at: new Date().toISOString()
    }, { onConflict: 'organization_id' });

    if (subErr) console.error(`Error assigning subscription to ${org.name}:`, subErr);

    if (planId !== 'plan_free') {
      const price = planId === 'plan_pro' ? 299 : 999;
      const { error: invErr } = await supabase.from('invoices').upsert({
        id: `inv_${org.id}`,
        invoice_number: `INV-${Math.floor(Math.random() * 10000)}`,
        organization_id: org.id,
        type: 'subscription',
        subtotal: price,
        tax_total: price * 0.1,
        discount_total: 0,
        total_amount: price * 1.1,
        status: 'paid',
        due_date: new Date().toISOString(),
        payment_status: 'paid',
        updated_at: new Date().toISOString()
      }, { onConflict: 'id' });

      if (invErr) console.error(`Error creating invoice for ${org.name}:`, invErr);
    }
  }

  console.log('✅ Subscriptions and Invoices Seeded');
  console.log('🎉 Done!');
}

main().catch(console.error);
