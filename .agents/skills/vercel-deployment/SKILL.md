---
name: vercel-deployment
description: Procedures and best practices for deploying Next.js applications to Vercel, managing environment variables, serverless functions, and production verification.
---

# Vercel Deployment Runbook

Use this skill when configuring, deploying, or troubleshooting the WattWatch Next.js application on Vercel.

## 1. Project Configuration (`vercel.json`)

Vercel automatically detects Next.js projects. A standard `vercel.json` configures build commands and framework settings:
```json
{
  "$schema": "https://openapi.vercel.sh/vercel.json",
  "framework": "nextjs",
  "buildCommand": "next build",
  "installCommand": "npm install"
}
```

## 2. Environment Variables Setup

When deploying to Vercel, mirror the `.env.local` settings in the Vercel Project Settings (**Settings > Environment Variables**):

| Variable Name | Environment | Description |
| :--- | :--- | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | Production, Preview, Dev | Supabase project URL (`https://<ref>.supabase.co`) |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Production, Preview, Dev | Supabase public/anon JWT key |
| `SUPABASE_SERVICE_ROLE_KEY` | Production, Preview, Dev | Private service key for administrative API routes |
| `DEVICE_ID` | Production, Preview, Dev | Physical device ID (`smart-wire-01`) |
| `DEVICE_API_KEY` | Production, Preview, Dev | Permanent device key for hardware authentication |

## 3. CLI Deployment Flow

1. **Deploy to Preview (or link project)**:
   ```bash
   npx vercel
   ```
2. **Deploy to Production**:
   ```bash
   npx vercel --prod
   ```

## 4. Post-Deployment Smoke Check

After deployment completes:
- [ ] Open the generated `*.vercel.app` URL in a browser.
- [ ] Test Email/Password sign-in and registration against Supabase Auth.
- [ ] Verify that Route Handlers (`/api/device/ingest`, `/api/device/pair`) respond with valid JSON.
- [ ] Check Vercel Function Logs for any runtime exceptions or missing environment variables.
