# KantaSwara 🎙️

KantaSwara is an enterprise-grade, B2B AI Voice Agent Infrastructure platform built for scale. It enables organizations to build, deploy, and manage AI voice agents with seamless integrations, complex workflows, and robust multi-tenant security.

## 🚀 Tech Stack

- **Framework:** [Next.js 15](https://nextjs.org/) (App Router)
- **Library:** [React 19](https://react.dev/)
- **Language:** [TypeScript](https://www.typescriptlang.org/)
- **Styling:** [Tailwind CSS](https://tailwindcss.com/) & [shadcn/ui](https://ui.shadcn.com/)
- **Database & Auth:** [Supabase](https://supabase.com/) (PostgreSQL)
- **Deployment:** Vercel / AWS

## 📁 Architecture Overview

The repository follows a strict feature-first, enterprise-grade architecture:

- `src/app/`: Next.js App Router definitions (Pages & API Routes).
  - `(marketing)/`: Public landing pages (Home, Terms, Privacy).
  - `(auth)/`: Authentication flows (Login, Register, Callback, etc.).
  - `(platform)/`: The core B2B dashboard for client organizations.
  - `(onboarding)/`: Organization setup flows.
  - `delivery-console/`: Specialized portal for the delivery & engineering teams.
  - `superadmin/`: Internal platform management and monitoring.
- `src/features/`: Feature-bound components, hooks, and services (e.g., `auth`, `landing`, `superadmin`).
- `src/components/`: Reusable, generic UI components (e.g., shadcn/ui, layout shells).
- `src/lib/`: Core utilities, API clients, and Supabase configuration.
- `src/types/`: Shared TypeScript definitions.
- `supabase/migrations/`: Database schema and RLS policies.

For a deeper dive, see [ARCHITECTURE.md](ARCHITECTURE.md).

## 🛠️ Getting Started

### Prerequisites

- Node.js 18.x or higher
- npm, yarn, or pnpm
- Supabase CLI (optional, for local DB development)

### Environment Variables

Copy the `.env.local.example` file to `.env.local` and fill in your Supabase credentials:

```bash
cp .env.local.example .env.local
```

### Installation

```bash
npm install
# or
yarn install
```

### Running the Development Server

```bash
npm run dev
# or
yarn dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

## 🤝 Contributing

We welcome contributions! Please see our [Contributing Guidelines](CONTRIBUTING.md) for more details on how to get started.

## 📄 License

This project is proprietary and confidential. All rights reserved.
