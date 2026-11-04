---
name: supabase-postgres-auth
description: Guide for developing with Supabase, PostgreSQL DDL, Row-Level Security (RLS) policies, Realtime WebSocket feeds, and secure Email/Password authentication.
---

# Supabase, PostgreSQL & Auth Runbook

Use this skill when modifying database schemas, writing Row-Level Security (RLS) policies, authoring PostgreSQL stored procedures (RPCs), or integrating Supabase Auth and Realtime.

## 1. Schema & Migration Conventions (`supabase/schema.sql`)

- **Table Creation**:
  - Always use `create table if not exists public.<table_name>`.
  - Include constraints (`check`, `not null`, `default`, `primary key`, `foreign key on delete cascade`).
  - Add `updated_at timestamptz not null default now()`.
- **Search Path Security on RPCs**:
  - For `security definer` functions, always specify:
    ```sql
    set search_path = public, extensions
    ```
    This prevents search-path hijacking and ensures extensions like `pgcrypto` (`digest()`, `gen_random_uuid()`) resolve properly.

## 2. Row-Level Security (RLS) Hardening

- **Enable RLS on every table**:
  ```sql
  alter table public.<table_name> enable row level security;
  ```
- **Strict Non-Anonymous Verification**:
  ```sql
  create or replace function public.is_verified_user()
  returns boolean language sql stable as $$
    select auth.uid() is not null
      and coalesce((auth.jwt()->>'is_anonymous')::boolean, false) = false;
  $$;
  ```
- **User Ownership Isolation**:
  - Scope all personal data with `user_id = auth.uid()`.
  - For physical hardware or shared resources, enforce time-bounded leases (e.g. `active_until > now()`).

## 3. Realtime Channels

- Ensure tables have Realtime enabled in `supabase_realtime` publication:
  ```sql
  alter publication supabase_realtime add table public.<table_name>;
  ```
- In the client, subscribe via `supabase.channel(...)` listening for `postgres_changes`.
- Always clean up subscriptions when components unmount using `supabase.removeChannel(channel)`.

## 4. Hardware Telemetry Ingestion via Permanent Key

- Never store raw device secret keys in the database.
- Store the SHA-256 hash (`device_key_hash`) in `public.devices`.
- Validate telemetry via `public.ingest_device_telemetry(p_device_id, p_device_key, ...)` using `encode(digest(p_device_key, 'sha256'), 'hex') = device_key_hash`.
