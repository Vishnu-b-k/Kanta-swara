import {
  createParamDecorator,
  ExecutionContext,
  SetMetadata,
  UseGuards,
  applyDecorators,
  ForbiddenException,
  CanActivate,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { SupabaseAuthGuard } from './supabase.guard';
import type { Request } from 'express';

// ─────────────────────────────────────────────────────────────────────────────
// Parameter Decorators
// ─────────────────────────────────────────────────────────────────────────────

/**
 * @CurrentUser() — injects the Supabase auth user from request.user
 *
 * @example
 * @Get('/me')
 * getMe(@CurrentUser() user: SupabaseUser) { ... }
 */
export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest<Request>();
    return (request as any).user;
  }
);

/**
 * @CurrentProfile() — injects the full UserProfile from request.profile
 *
 * @example
 * @Get('/profile')
 * getProfile(@CurrentProfile() profile: UserProfile) { ... }
 */
export const CurrentProfile = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest<Request>();
    return (request as any).profile;
  }
);

/**
 * @CurrentOrg() — injects the tenant organization ID from request.tenantId
 *
 * @example
 * @Get('/agents')
 * getAgents(@CurrentOrg() orgId: string) { ... }
 */
export const CurrentOrg = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest<Request>();
    return (request as any).tenantId as string;
  }
);

// ─────────────────────────────────────────────────────────────────────────────
// RBAC Role Guard
// ─────────────────────────────────────────────────────────────────────────────

export const ROLES_KEY = 'roles';

/**
 * @RequireRole('org_admin', 'super_admin')
 * Sets metadata for RoleGuard to enforce.
 */
export const RequireRole = (...roles: string[]) =>
  SetMetadata(ROLES_KEY, roles);

const ROLE_ORDER = ['viewer', 'agent', 'manager', 'org_admin', 'super_admin'];

/**
 * RoleGuard — enforces minimum role level set by @RequireRole()
 *
 * Must be combined with SupabaseAuthGuard and TenantMiddleware.
 *
 * @example
 * @UseGuards(SupabaseAuthGuard, RoleGuard)
 * @RequireRole('org_admin')
 * @Delete('/agents/:id')
 * deleteAgent(...) { ... }
 */
@Injectable()
export class RoleGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(ctx: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<string[]>(ROLES_KEY, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);

    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    const request = ctx.switchToHttp().getRequest<Request>();
    const profile = (request as any).profile;

    if (!profile) {
      throw new ForbiddenException('Profile not loaded');
    }

    const userRoleIdx = ROLE_ORDER.indexOf(profile.role);
    const hasAccess = requiredRoles.some((role) => {
      const requiredIdx = ROLE_ORDER.indexOf(role);
      return userRoleIdx >= requiredIdx;
    });

    if (!hasAccess) {
      throw new ForbiddenException(
        `Insufficient permissions. Required: ${requiredRoles.join(' or ')}`
      );
    }

    return true;
  }
}

/**
 * @Auth() — combined decorator for authentication + role guard.
 *
 * @example
 * @Auth('manager')
 * @Get('/agents')
 * getAgents() { ... }
 */
export const Auth = (...roles: string[]) =>
  applyDecorators(
    UseGuards(SupabaseAuthGuard, RoleGuard),
    RequireRole(...roles)
  );
