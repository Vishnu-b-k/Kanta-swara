import {
  Controller,
  Post,
  Get,
  Body,
  UseGuards,
  HttpCode,
  HttpStatus,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { AuthService } from './auth.service';
import { SupabaseAuthGuard } from './supabase.guard';
import { CurrentUser, CurrentProfile } from './decorators';
import {
  RegisterDto,
  LoginDto,
  ForgotPasswordDto,
  ResetPasswordDto,
} from './dto/auth.dto';

/**
 * AuthController
 *
 * POST /auth/register       — Register new user + org
 * POST /auth/login          — Login (handled by Supabase client-side; this is for reference)
 * POST /auth/logout         — Sign out other sessions
 * POST /auth/refresh        — Handled by Supabase client-side
 * POST /auth/forgot-password — Send reset email
 * POST /auth/reset-password — Update password
 * GET  /auth/me             — Get current user profile
 */
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  // ── POST /auth/register ────────────────────────────────────────────────────
  /**
   * Register a new organization and its first admin user.
   *
   * Request body:
   * {
   *   "email": "jane@acme.com",
   *   "password": "SecurePass1!",
   *   "full_name": "Jane Smith",
   *   "organization_name": "Acme Corp",
   *   "phone": "+1 555 000 0000"  // optional
   * }
   *
   * Response 201:
   * {
   *   "user": { "id": "...", "email": "...", "email_confirmed_at": null },
   *   "profile": { ... },
   *   "organization": { ... },
   *   "message": "Registration successful. Please verify your email."
   * }
   */
  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  async register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  // ── POST /auth/login ───────────────────────────────────────────────────────
  /**
   * NOTE: Login is handled entirely on the frontend via Supabase client SDK.
   * supabase.auth.signInWithPassword() is called directly from the browser.
   *
   * This endpoint is provided for documentation and for server-to-server
   * integrations that cannot use the browser SDK.
   *
   * For standard frontend auth, do NOT call this endpoint.
   */
  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(@Body() _dto: LoginDto) {
    return {
      message:
        'Use Supabase client SDK (supabase.auth.signInWithPassword) for browser login.',
    };
  }

  // ── POST /auth/logout ──────────────────────────────────────────────────────
  /**
   * Signs out other sessions. The current session is invalidated client-side.
   *
   * Requires: Authorization: Bearer <access_token>
   *
   * Response 200: { "message": "Signed out successfully" }
   */
  @Post('logout')
  @UseGuards(SupabaseAuthGuard)
  @HttpCode(HttpStatus.OK)
  async logout(@CurrentUser() user: { id: string }) {
    await this.authService.signOut(user.id);
    return { message: 'Signed out successfully' };
  }

  // ── POST /auth/refresh ─────────────────────────────────────────────────────
  /**
   * NOTE: Token refresh is handled automatically by the Supabase client SDK
   * and Next.js middleware (via @supabase/ssr).
   *
   * This endpoint documents the flow for reference only.
   */
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh() {
    return {
      message:
        'Token refresh is handled automatically by @supabase/ssr middleware.',
    };
  }

  // ── POST /auth/forgot-password ────────────────────────────────────────────
  /**
   * Sends a password reset email.
   *
   * Request body:
   * { "email": "jane@acme.com" }
   *
   * Response 200:
   * { "message": "If an account exists, a reset link has been sent." }
   */
  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  async forgotPassword(@Body() dto: ForgotPasswordDto) {
    return this.authService.forgotPassword(dto);
  }

  // ── POST /auth/reset-password ─────────────────────────────────────────────
  /**
   * Updates the user's password (backend-initiated).
   * For frontend flow, Supabase client handles this directly.
   *
   * Requires: Authorization: Bearer <access_token>
   *
   * Request body:
   * { "password": "NewSecurePass1!" }
   *
   * Response 200: { "message": "Password updated successfully" }
   */
  @Post('reset-password')
  @UseGuards(SupabaseAuthGuard)
  @HttpCode(HttpStatus.OK)
  async resetPassword(
    @CurrentUser() user: { id: string },
    @Body() dto: ResetPasswordDto
  ) {
    await this.authService.resetPassword(user.id, dto);
    return { message: 'Password updated successfully' };
  }

  // ── GET /auth/me ──────────────────────────────────────────────────────────
  /**
   * Returns the current user's profile + organization.
   *
   * Requires: Authorization: Bearer <access_token>
   *
   * Response 200:
   * {
   *   "id": "...",
   *   "full_name": "Jane Smith",
   *   "email": "jane@acme.com",
   *   "role": "org_admin",
   *   "organization_id": "...",
   *   "organization": { ... },
   *   ...
   * }
   */
  @Get('me')
  @UseGuards(SupabaseAuthGuard)
  @HttpCode(HttpStatus.OK)
  async getMe(@CurrentUser() user: { id: string }) {
    return this.authService.getMe(user.id);
  }
}
