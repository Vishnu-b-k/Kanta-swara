'use server';

import { createClient } from '@server/lib/supabase/server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';

export async function completeSetup(formData: FormData) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return { success: false, error: 'Not authenticated' };
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('organization_id')
    .eq('id', user.id)
    .single();

  if (!profile || !profile.organization_id) {
    return { success: false, error: 'Profile or Organization not found' };
  }

  const businessDomain = formData.get('business_domain') as string;
  const country = formData.get('country') as string;
  const timezone = formData.get('timezone') as string;
  const businessHours = formData.get('business_hours') as string;

  // We are storing this in org_settings
  const { error } = await supabase
    .from('org_settings')
    .update({
      timezone,
      branding: { business_domain: businessDomain, country, business_hours: businessHours },
    })
    .eq('organization_id', profile.organization_id);

  if (error) {
    return { success: false, error: error.message };
  }

  // To mark the organization as setup complete, we will update the settings JSON on organization
  await supabase
    .from('organizations')
    .update({
      settings: { setup_completed: true }
    })
    .eq('id', profile.organization_id);

  revalidatePath('/dashboard');
  redirect('/dashboard');
}
