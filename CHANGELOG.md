# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- Enterprise-grade Feature-First Architecture layout across the repository.
- Dedicated `delivery-console` routing layer and specific UI features.
- Dedicated `superadmin` routing layer with centralized platform management.
- Complete public landing page (`marketing`) suite including Terms and Privacy placeholder pages.
- Robust B2B multi-tenant registration flow with organization setup handling.
- Graceful recovery flow for users logging in without an assigned organization profile (`/api/auth/logout-and-register`).

### Fixed
- Infinite redirect loop in `middleware.ts` for users lacking profiles by introducing a forced logout and re-registration flow.
- CSS layout bug causing the auth forms on short screens to clip the top headers (replaced `items-center` with `my-auto` in scrollable flex containers).
- Invisible text issues on standard markdown pages (Terms & Privacy) by assigning explicit text colors.
- Removed excessive debugging logs (115+ instances) and deprecated/temporary AI patch scripts.
- Resolved all Next.js hydration issues and `@ts-nocheck` usages in `src/hooks`.

### Changed
- Centralized database client access to `server/lib/supabase` (for server contexts) and `src/lib/supabase/client` (for client components).
- Enforced strict dependency directions (Pages -> Features -> Components -> Lib).
