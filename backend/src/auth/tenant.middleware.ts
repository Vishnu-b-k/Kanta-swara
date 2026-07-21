import {
  Injectable,
  NestMiddleware,
  UnauthorizedException,
  ForbiddenException,
} from '@nestjs/common';
import type { Request, Response, NextFunction } from 'express';
import { PrismaService } from '../prisma/prisma.service';
import type { UserProfile } from './types/user.types';

/**
 * TenantMiddleware
 *
 * Runs after SupabaseAuthGuard. Reads the tenant context from:
 * 1. X-Tenant-ID header (frontend always sends this)
 * 2. Falls back to the user's own organization_id from their profile
 *
 * Validates membership and attaches:
 *   - request.tenantId (organization UUID)
 *   - request.profile  (full UserProfile)
 *
 * Usage: Apply globally or per-module in NestJS:
 *   consumer
 *     .apply(TenantMiddleware)
 *     .forRoutes({ path: '*', method: RequestMethod.ALL });
 */
@Injectable()
export class TenantMiddleware implements NestMiddleware {
  constructor(private readonly prisma: PrismaService) {}

  async use(req: Request, _res: Response, next: NextFunction): Promise<void> {
    const user = (req as any).user;

    if (!user) {
      // Guard hasn't run yet — skip (auth routes)
      return next();
    }

    // Fetch the user's profile from DB
    const profile = await this.prisma.userProfile.findUnique({
      where: { id: user.id, deletedAt: null },
      include: { organization: true },
    });

    if (!profile) {
      throw new UnauthorizedException('User profile not found');
    }

    if (!profile.isActive) {
      throw new ForbiddenException('User account is deactivated');
    }

    if (!profile.organization.isActive) {
      throw new ForbiddenException('Organization is deactivated');
    }

    // Validate X-Tenant-ID if provided
    const requestedTenantId = req.headers['x-tenant-id'] as string | undefined;
    if (
      requestedTenantId &&
      requestedTenantId !== profile.organizationId &&
      profile.role !== 'super_admin'
    ) {
      throw new ForbiddenException(
        'You do not have access to the requested organization'
      );
    }

    // Super admins can impersonate tenants
    const tenantId =
      profile.role === 'super_admin' && requestedTenantId
        ? requestedTenantId
        : profile.organizationId;

    (req as any).tenantId = tenantId;
    (req as any).profile = profile as UserProfile;

    // Update last_seen (non-blocking)
    this.prisma.userProfile
      .updateMany({
        where: {
          id: user.id,
          OR: [
            { lastSeenAt: null },
            {
              lastSeenAt: {
                lt: new Date(Date.now() - 5 * 60 * 1000), // 5 minutes ago
              },
            },
          ],
        },
        data: { lastSeenAt: new Date() },
      })
      .catch(() => {
        // Non-critical — don't fail the request
      });

    next();
  }
}
