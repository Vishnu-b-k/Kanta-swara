import { Module, MiddlewareConsumer, RequestMethod } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { SupabaseAuthGuard } from './supabase.guard';
import { TenantMiddleware } from './tenant.middleware';
import { RoleGuard } from './decorators';
// import { PrismaModule } from '../prisma/prisma.module';

/**
 * AuthModule
 *
 * Exports:
 * - SupabaseAuthGuard (use with @UseGuards in other modules)
 * - RoleGuard
 * - AuthService (for programmatic auth operations)
 */
@Module({
  // imports: [PrismaModule],
  controllers: [AuthController],
  providers: [AuthService, SupabaseAuthGuard, RoleGuard],
  exports: [AuthService, SupabaseAuthGuard, RoleGuard],
})
export class AuthModule {
  /**
   * Apply TenantMiddleware to all authenticated routes.
   * Exclude public auth endpoints.
   */
  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply(TenantMiddleware)
      .exclude(
        { path: 'auth/register', method: RequestMethod.POST },
        { path: 'auth/login', method: RequestMethod.POST },
        { path: 'auth/forgot-password', method: RequestMethod.POST },
        { path: 'auth/callback', method: RequestMethod.GET }
      )
      .forRoutes({ path: '*', method: RequestMethod.ALL });
  }
}
