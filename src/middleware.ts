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
  const { response, user, supabase } = await updateSession(request);

  // ─── Auth Routes ───────────────────────────────────────────────────────────
  // If already authenticated, redirect away from login/register
  const authRoutes = ['/login', '/register', '/forgot-password'];
  const isAuthRoute = authRoutes.some((route) => pathname.startsWith(route) && !pathname.includes('/pending-approval'));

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

  // ─── Console / Internal Routes ─────────────────────────────────────────────
  const isConsoleRoute = pathname.startsWith('/console');
  const consoleAuthRoutes = ['/console/login', '/console/forgot-password', '/console/reset-password', '/console/activate-account'];
  const isConsoleAuthRoute = consoleAuthRoutes.some((route) => pathname.startsWith(route));
  
  if (isConsoleRoute) {
    if (!user) {
      if (!isConsoleAuthRoute) {
        const redirectUrl = request.nextUrl.clone();
        redirectUrl.pathname = '/console/login';
        redirectUrl.searchParams.set('redirect', pathname);
        return NextResponse.redirect(redirectUrl);
      }
      return response;
    }

    // User is logged in. Check if they are an Employee via JWT claims
    const isEmployeeClaim = user.app_metadata?.is_employee === 'true';
    
    if (!isEmployeeClaim) {
      // Organization user trying to access /console -> 403 or redirect
      const redirectUrl = request.nextUrl.clone();
      redirectUrl.pathname = '/dashboard';
      return NextResponse.redirect(redirectUrl);
    }

    const employeeRole = user.app_metadata?.employee_role;
    const employeeStatus = user.app_metadata?.employee_status;

    // Is an Employee
    if (employeeStatus !== 'ACTIVE') {
      // Account disabled
      if (pathname !== '/console/login') {
        const redirectUrl = request.nextUrl.clone();
        redirectUrl.pathname = '/console/login';
        redirectUrl.searchParams.set('error', 'account_disabled');
        return NextResponse.redirect(redirectUrl);
      }
      return response;
    }

    if (isConsoleAuthRoute) {
      // Authenticated employee accessing login -> redirect to role-based dashboard
      const redirectUrl = request.nextUrl.clone();
      if (employeeRole === 'SUPER_ADMIN') redirectUrl.pathname = '/console/super-admin';
      else if (employeeRole === 'AI_SOLUTIONS_ADMIN') redirectUrl.pathname = '/console/solutions-admin';
      else if (employeeRole === 'SUPPORT_ADMIN') redirectUrl.pathname = '/console/support';
      else redirectUrl.pathname = '/console';
      
      return NextResponse.redirect(redirectUrl);
    }

    // Protect specific role routes
    if (pathname.startsWith('/console/super-admin') && employeeRole !== 'SUPER_ADMIN') {
      const redirectUrl = request.nextUrl.clone();
      redirectUrl.pathname = '/console';
      return NextResponse.redirect(redirectUrl);
    }
    if (pathname.startsWith('/console/solutions-admin') && employeeRole !== 'AI_SOLUTIONS_ADMIN') {
      const redirectUrl = request.nextUrl.clone();
      redirectUrl.pathname = '/console';
      return NextResponse.redirect(redirectUrl);
    }

    return response;
  }

  // ─── Protected Customer Routes ─────────────────────────────────────────────
  // Only query DB if user is trying to access a protected route or auth route
  if (user && (isProtectedRoute || isAuthRoute)) {
    // Check if this is an internal employee trying to access customer routes
    const isEmployeeClaim = user.app_metadata?.is_employee === 'true';

    if (isEmployeeClaim) {
      // Internal employees cannot access customer dashboard
      if (isProtectedRoute) {
        const redirectUrl = request.nextUrl.clone();
        redirectUrl.pathname = '/console';
        return NextResponse.redirect(redirectUrl);
      }
    } else {
      // Organization user
      const orgId = user.app_metadata?.organization_id;
      const orgStatus = user.app_metadata?.organization_status || 'approved';

      if (!orgId) {
        // User has no organization yet
        if (isProtectedRoute) {
          const redirectUrl = request.nextUrl.clone();
          redirectUrl.pathname = '/register';
          return NextResponse.redirect(redirectUrl);
        }
      } else {
        const isPending = orgStatus === 'pending_approval' || orgStatus === 'pending';

        if (isPending) {
          if (isProtectedRoute || isAuthRoute) {
            const redirectUrl = request.nextUrl.clone();
            redirectUrl.pathname = '/register/pending-approval';
            return NextResponse.redirect(redirectUrl);
          }
        } else {
          // Approved org
          if (isAuthRoute) {
            const redirectUrl = request.nextUrl.clone();
            redirectUrl.pathname = '/dashboard';
            return NextResponse.redirect(redirectUrl);
          }
        }
      }
    }
  }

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
