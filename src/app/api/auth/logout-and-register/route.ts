import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { createClient } from '@server/lib/supabase/server';

export async function GET(request: NextRequest) {
  const supabase = await createClient();
  
  // Sign the user out so they can start fresh
  await supabase.auth.signOut();
  
  // Redirect them to the register page with an error flag
  const redirectUrl = request.nextUrl.clone();
  redirectUrl.pathname = '/register';
  redirectUrl.searchParams.set('error', 'no_account');
  
  return NextResponse.redirect(redirectUrl);
}
