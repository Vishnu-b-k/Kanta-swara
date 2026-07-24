/**
 * seed-admin.mjs
 * Run: node seed-admin.mjs
 * Sets maniarasan.j@mca.christuniversity.in as org_admin
 */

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

const TARGET_EMAIL = env.ADMIN_EMAIL || process.env.ADMIN_EMAIL || 'smartcitycms@gmail.com';

async function main() {
  console.log('🔍 Looking up user:', TARGET_EMAIL);

  // 1. Check profile exists
  const { data: profile, error: profileErr } = await supabase
    .from('profiles')
    .select('id, email, role, organization_id')
    .eq('email', TARGET_EMAIL)
    .single();

  if (profileErr || !profile) {
    console.log('⚠️  Profile not found. Creating organization + profile...');

    // Get auth user
    const { data: { users }, error: usersErr } = await supabase.auth.admin.listUsers();
    if (usersErr) { console.error('❌ Failed to list users:', usersErr.message); process.exit(1); }

    const authUser = users.find(u => u.email === TARGET_EMAIL);
    if (!authUser) {
      console.error('❌ No auth user found for', TARGET_EMAIL);
      console.log('   → Register at http://localhost:3000/register first, then re-run this script.');
      process.exit(1);
    }

    // Create org
    const { data: org, error: orgErr } = await supabase
      .from('organizations')
      .upsert({ name: 'KantaSwara HQ', slug: 'kantaswara-hq', is_active: true }, { onConflict: 'slug' })
      .select('id')
      .single();

    if (orgErr) { console.error('❌ Failed to create org:', orgErr.message); process.exit(1); }
    console.log('✅ Organization ready:', org.id);

    // Create profile
    const { error: insertErr } = await supabase.from('profiles').upsert({
      id: authUser.id,
      organization_id: org.id,
      full_name: authUser.user_metadata?.full_name ?? 'Maniarasan',
      email: TARGET_EMAIL,
      role: 'org_admin',
    }, { onConflict: 'id' });

    if (insertErr) { console.error('❌ Failed to create profile:', insertErr.message); process.exit(1); }
    console.log('✅ Profile created with role: org_admin');

  } else {
    console.log('✅ Profile found. Current role:', profile.role);

    // Update to super_admin
    const { error: updateErr } = await supabase
      .from('profiles')
      .update({ role: 'org_admin' })
      .eq('email', TARGET_EMAIL);

    if (updateErr) { console.error('❌ Failed to update role:', updateErr.message); process.exit(1); }
    console.log('✅ Role updated to: org_admin');
  }

  // Verify
  const { data: final } = await supabase
    .from('profiles')
    .select('email, role, organization_id')
    .eq('email', TARGET_EMAIL)
    .single();

  console.log('\n🎉 Done!');
  console.log('   Email:', final?.email);
  console.log('   Role: ', final?.role);
  console.log('\n→ Open: http://localhost:3000/superadmin/dashboard');
}

main().catch(err => { console.error(err); process.exit(1); });
