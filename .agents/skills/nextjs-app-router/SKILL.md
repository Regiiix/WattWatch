---
name: nextjs-app-router
description: Comprehensive best practices and development guide for Next.js App Router (v15+), TypeScript, Route Handlers, Server/Client components, and performance optimization.
---

# Next.js App Router Best Practices & Runbook

Use this skill when developing, refactoring, or optimizing pages, layouts, and API Route Handlers in the Next.js App Router.

## 1. Directory & Routing Architecture (`src/app/`)

- **Root Layout (`src/app/layout.tsx`)**:
  - Defines root `<html>` and `<body>` tags, global fonts, CSS imports, and app-wide metadata.
  - Keep root layout as a React Server Component (RSC) to maximize streaming and initial HTML performance.
- **Route Handlers (`src/app/api/**/route.ts`)**:
  - Export named HTTP method functions: `GET`, `POST`, `PUT`, `PATCH`, `DELETE`.
  - Use `NextRequest` and `NextResponse.json(data, { status })`.
  - Handle exceptions with `try/catch` and return structured JSON errors.
- **Client vs Server Components**:
  - Default to React Server Components (RSC) for data fetching, file reading, and security.
  - Add `'use client'` directive at the very top of files that require browser APIs, state (`useState`, `useEffect`), or interactive DOM event handlers.

## 2. Environment Variables & Security

- **Public variables**: Prefix with `NEXT_PUBLIC_` (e.g. `NEXT_PUBLIC_SUPABASE_URL`). Accessible in both browser and server.
- **Private secrets**: Never prefix with `NEXT_PUBLIC_` (e.g. `SUPABASE_SERVICE_ROLE_KEY`, `DEVICE_API_KEY`). Accessible only in server runtime (Route Handlers and Server Components).

## 3. Build & Static Analysis Verification

Before committing changes:
```bash
npm run build
npm test
```
Ensure no TypeScript errors or unhandled hydration mismatches exist.
