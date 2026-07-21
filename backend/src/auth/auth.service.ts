import {
  Injectable,
  UnauthorizedException,
  ConflictException,
  InternalServerErrorException,
  BadRequestException,
} from '@nestjs/common';
import { createClient } from '@supabase/supabase-js';
import { PrismaService } from '../prisma/prisma.service';
import type { RegisterDto, ForgotPasswordDto, ResetPasswordDto } from './dto/auth.dto';

/**
 * AuthService
 *
 * Handles all authentication operations using Supabase Auth
 * and Prisma for profile/organization management.
 */
@Injectable()
export class AuthService {
  private readonly supabaseAdmin = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Register a new user and organization.
   *
   * Flow:
   * 1. Create Supabase auth user (triggers handle_new_user() in DB)
   * 2. Return the created profile + organization
   *
   * Note: The DB trigger creates the org + profile automatically.
   * This endpoint just validates and initiates the process.
   */
  async register(dto: RegisterDto) {
    // Check if email already exists
    const existing = await this.prisma.userProfile.findUnique({
      where: { email: dto.email },
    });

    if (existing) {
      throw new ConflictException('An account with this email already exists');
    }

    // Create Supabase user — triggers handle_new_user()
    const { data, error } = await this.supabaseAdmin.auth.admin.createUser({
      email: dto.email,
      password: dto.password,
      email_confirm: false, // Send verification email
      user_metadata: {
        full_name: dto.full_name,
        organization_name: dto.organization_name,
        phone: dto.phone ?? null,
      },
    });

    if (error) {
      if (error.message.includes('already registered')) {
        throw new ConflictException('Email already registered');
      }
      throw new InternalServerErrorException(error.message);
    }

    // Wait a moment for trigger to complete
    await new Promise((r) => setTimeout(r, 500));

    // Fetch the created profile
    const profile = await this.prisma.userProfile.findUnique({
      where: { id: data.user.id },
      include: { organization: true },
    });

    if (!profile) {
      throw new InternalServerErrorException(
        'Profile creation failed. Please contact support.'
      );
    }

    return {
      user: {
        id: data.user.id,
        email: data.user.email!,
        email_confirmed_at: data.user.email_confirmed_at ?? null,
        created_at: data.user.created_at,
      },
      profile,
      organization: profile.organization,
      message: 'Registration successful. Please verify your email.',
    };
  }

  /**
   * Get the full profile + organization for a verified user.
   * Called by GET /auth/me
   */
  async getMe(userId: string) {
    const profile = await this.prisma.userProfile.findUnique({
      where: { id: userId, deletedAt: null },
      include: { organization: true },
    });

    if (!profile) {
      throw new UnauthorizedException('User profile not found');
    }

    return profile;
  }

  /**
   * Send a password reset email.
   */
  async forgotPassword(dto: ForgotPasswordDto): Promise<{ message: string }> {
    const { error } = await this.supabaseAdmin.auth.admin.generateLink({
      type: 'recovery',
      email: dto.email,
      options: {
        redirectTo: `${process.env.NEXT_PUBLIC_APP_URL}/reset-password`,
      },
    });

    if (error) {
      throw new InternalServerErrorException(error.message);
    }

    // Always return success to prevent email enumeration
    return {
      message:
        'If an account with that email exists, a reset link has been sent.',
    };
  }

  /**
   * Reset password for a user using their access token.
   * Frontend calls Supabase directly; this endpoint is for backend-initiated resets.
   */
  async resetPassword(userId: string, dto: ResetPasswordDto): Promise<void> {
    if (!dto.password) {
      throw new BadRequestException('Password is required');
    }

    const { error } = await this.supabaseAdmin.auth.admin.updateUserById(
      userId,
      { password: dto.password }
    );

    if (error) {
      throw new InternalServerErrorException(error.message);
    }
  }

  /**
   * Sign out all other sessions for a user.
   * The primary session (frontend) handles its own signOut.
   */
  async signOut(userId: string): Promise<void> {
    await this.supabaseAdmin.auth.admin.signOut(userId, 'others');
  }

  /**
   * Verify a JWT and return the Supabase user.
   * Used internally by SupabaseAuthGuard.
   */
  async verifyToken(token: string) {
    const {
      data: { user },
      error,
    } = await this.supabaseAdmin.auth.getUser(token);

    if (error || !user) {
      throw new UnauthorizedException('Invalid or expired token');
    }

    return user;
  }
}
