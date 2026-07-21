import {
  Injectable,
  CanActivate,
  ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';
import { createClient } from '@supabase/supabase-js';
import type { Request } from 'express';

/**
 * SupabaseAuthGuard
 *
 * Validates the Supabase JWT from the Authorization header.
 * Attaches the decoded user to request.user on success.
 *
 * Usage:
 *   @UseGuards(SupabaseAuthGuard)
 *   @Get('/protected')
 *   getProtected(@CurrentUser() user: SupabaseUser) { ... }
 */
@Injectable()
export class SupabaseAuthGuard implements CanActivate {
  private readonly supabaseAdmin = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    }
  );

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    const token = this.extractBearerToken(request);

    if (!token) {
      throw new UnauthorizedException('No authorization token provided');
    }

    const {
      data: { user },
      error,
    } = await this.supabaseAdmin.auth.getUser(token);

    if (error || !user) {
      throw new UnauthorizedException('Invalid or expired token');
    }

    // Attach the user to the request for use by decorators
    (request as any).user = user;
    return true;
  }

  private extractBearerToken(request: Request): string | null {
    const [type, token] = request.headers.authorization?.split(' ') ?? [];
    return type === 'Bearer' ? token : null;
  }
}
