# System Architecture & Standards

This document outlines the architectural patterns and coding standards used in KantaSwara.

## 🏗️ Folder Structure

KantaSwara follows a **Feature-First Architecture** rather than a traditional type-based architecture (e.g., grouping all components in one folder, all hooks in another). This ensures that domains remain highly cohesive and loosely coupled.

```text
src/
├── app/                  # Next.js App Router (Routing & Layouts)
│   ├── (auth)/           # Authentication routes
│   ├── (marketing)/      # Public landing pages
│   ├── (platform)/       # B2B Dashboard (Organizations)
│   ├── delivery-console/ # Internal tool for deployment teams
│   └── superadmin/       # Platform-wide administration
├── components/           # Generic, globally shared UI components
│   ├── common/           # Brand assets, Logos
│   ├── layout/           # Shared app shells and navbars
│   └── ui/               # shadcn/ui and atomic elements
├── features/             # Domain-specific logic & components
│   ├── auth/             # Auth-specific components and UI
│   ├── delivery-console/ # Delivery console features
│   ├── landing/          # Landing page sections (Hero, FAQ)
│   └── superadmin/       # Superadmin tables, modals
├── hooks/                # Globally shared React hooks
├── lib/                  # Core utilities and configuration
│   ├── constants/        # Enums, Routes, Permissions
│   ├── store/            # Global state (Zustand)
│   └── supabase/         # DB Clients (Server & Client)
├── providers/            # React Context Providers (Auth, Theme)
├── services/             # API integration layers
└── types/                # Global TypeScript definitions
```

## 📐 Design Principles

### 1. Feature Isolation
Features should be self-contained within `src/features/[feature-name]`. A feature folder can contain its own `components`, `hooks`, `utils`, and `types` if they are only relevant to that specific domain.

### 2. Server vs Client Components
- Default to **Server Components** for data fetching and layout rendering.
- Use **Client Components** (`'use client'`) only at the leaves of the component tree where interactivity, state (`useState`), or lifecycle effects (`useEffect`) are required.

### 3. Route Handlers & Data Access
- Database access occurs via **Supabase**.
- Avoid exposing direct DB calls in Client Components. Instead, use Server Actions or Route Handlers (`api/`) to enforce Row Level Security (RLS) safely.

### 4. Styling & Theming
- Tailwind CSS is the standard for styling.
- Avoid writing custom `.css` modules unless absolutely necessary for complex animations. Use Tailwind utility classes.
- KantaSwara utilizes a dark-mode first design aesthetic featuring `zinc` and `orange` core themes.

## 🔒 Security & Multi-tenancy

KantaSwara is a multi-tenant B2B platform. Data isolation is enforced at the database level using Supabase **Row Level Security (RLS)**.

- **`organizations`**: The core tenant entity.
- **`profiles`**: Links an `auth.users` identity to an `organization`.
- Every table that contains tenant data MUST have an `organization_id` column and an RLS policy that checks `auth.uid()` against the `profiles` table to ensure the user belongs to the correct organization.
