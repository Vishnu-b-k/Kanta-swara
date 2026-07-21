const { createClient } = require('@supabase/supabase-js');
require('dotenv').config({ path: '.env.local' });

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

async function setSuperAdmin() {
  const email = 'smartcitycms@gmail.com';
  console.log(`Setting ${email} to super_admin...`);
  
  const { data, error } = await supabaseAdmin
    .from('profiles')
    .update({ role: 'super_admin' })
    .eq('email', email)
    .select();

  if (error) {
    console.error('Error updating profile:', error);
  } else {
    console.log('Successfully updated role:', data);
  }
}

setSuperAdmin();
