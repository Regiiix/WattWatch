---
name: codebase-cleaner
description: Systematic procedure to audit, identify dead code, purge legacy artifacts, prune unused dependencies, and standardize formatting across the WattWatch codebase.
---

# Codebase Cleaner Skill for WattWatch

Use this skill when auditing, pruning, or standardizing files across the repository after major architectural migrations.

## 1. Scope & Audit Checklist

1. **Legacy Backend Artifacts**:
   - Check for legacy Firebase service-account JSON keys, obsolete Firebase database rules (`database.rules.json`), or deprecated custom token scripts.
   - Archive or remove files that are no longer referenced in `package.json` scripts or automated tests.

2. **Unused Dependencies & Package Pruning**:
   - Audit root `package.json` and sub-packages (e.g. `device-provisioning/package.json`).
   - Remove unused dependencies (e.g., `firebase-admin` when provisioning only requires native Node `crypto`).

3. **Dead Code & Comment Cleanup**:
   - Remove dead code paths, obsolete fallback functions, or deprecated polyfills.
   - Retain documentation comments explaining architectural boundaries, safety requirements, and calculation rationale.

4. **Environment & Git Hygiene**:
   - Verify that `.gitignore` prevents leaks of `.env.local`, `.env.*.local`, `.next/`, `secrets.h`, and credential JSONs.
   - Ensure all example configurations (`.env.example`, `secrets.example.h`) are updated and sanitized.

5. **Test & Build Verification**:
   - Always run `npm test` and `npm run test:all` after any cleanup pass to ensure zero functional regression.
