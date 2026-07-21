import { updateSession } from '@/lib/supabase/middleware';
import { NextResponse, type NextRequest } from 'next/server';

/**
 * Next.js Middleware — runs on every matched request.
 *
 * Responsibilities:
 * 1. Refresh Supabase session cookies (keep user logged in)
 * 2. Redirect unauthenticated users to /login for protected routes
 * 3. Redirect authenticated users away from auth pages to /dashboard
 */
export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Update session and get current user
  const { response, user } = await updateSession(request);

  // ─── Auth Routes ───────────────────────────────────────────────────────────
  // If already authenticated, redirect away from login/register
  const authRoutes = ['/login', '/register', '/forgot-password'];
  const isAuthRoute = authRoutes.some((route) => pathname.startsWith(route));

  if (isAuthRoute && user) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = '/dashboard';
    return NextResponse.redirect(redirectUrl);
  }

  // ─── Protected Routes ──────────────────────────────────────────────────────
  // These routes require authentication
  const protectedPrefixes = [
    '/dashboard',
    '/agents',
    '/workflows',
    '/calls',
    '/knowledge',
    '/leads',
    '/analytics',
    '/settings',
    '/superadmin',
  ];
  const isProtectedRoute = protectedPrefixes.some((prefix) =>
    pathname.startsWith(prefix)
  );

  if (isProtectedRoute && !user) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = '/login';
    redirectUrl.searchParams.set('redirect', pathname);
    return NextResponse.redirect(redirectUrl);
  }

  return response;
}

export const config = {
  matcher: [
    /*
     * Match all request paths except:
     * - _next/static (static files)
     * - _next/image (image optimization)
     * - favicon.ico, sitemap.xml, robots.txt
     * - Public files in /public folder (fonts, images, etc.)
     * - API routes that handle their own auth
     */
    '/((?!_next/static|_next/image|favicon.ico|sitemap.xml|robots.txt|fonts/|images/|icons/|api/).*)',
  ],
};
