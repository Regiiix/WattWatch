"use client";

import React from "react";

export const WorkspaceInitialSkeleton: React.FC = () => (
  <div
    className="ww-page-shell w-full px-3 sm:px-6 lg:px-10 xl:px-12 py-4 sm:py-6 flex flex-col gap-4 sm:gap-6"
    role="status"
    aria-label="Loading household dashboard"
  >
    <span className="sr-only">Loading your household dashboard...</span>
    <div className="flex items-center justify-between gap-3">
      <div className="ww-skeleton h-7 w-48 rounded-lg" />
      <div className="ww-skeleton h-9 w-36 rounded-xl" />
    </div>
    <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 sm:gap-4">
      {[0, 1, 2].map((idx) => (
        <div
          key={idx}
          className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5 space-y-3"
        >
          <div className="ww-skeleton h-3.5 w-28 rounded" />
          <div className="ww-skeleton h-8 w-36 rounded-md" />
          <div className="ww-skeleton h-2.5 w-full rounded-full" />
        </div>
      ))}
    </div>
    <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3.5">
      <div className="ww-skeleton h-4 w-44 rounded" />
      <div className="ww-skeleton h-14 w-full rounded-xl" />
      <div className="ww-skeleton h-14 w-full rounded-xl" />
    </div>
  </div>
);

export const TabPanelSkeleton: React.FC<{ label: string }> = ({ label }) => (
  <div
    className="ww-page-shell w-full px-3 sm:px-6 lg:px-10 xl:px-12 py-4 sm:py-6 flex flex-col gap-4 sm:gap-6"
    role="status"
    aria-label={label}
  >
    <span className="sr-only">{label}</span>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="ww-skeleton h-7 w-44 rounded-lg" />
      <div className="ww-skeleton h-9 w-32 rounded-xl" />
    </div>
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
      {[0, 1, 2].map((idx) => (
        <div
          key={idx}
          className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5 space-y-2"
        >
          <div className="ww-skeleton h-3 w-24 rounded" />
          <div className="ww-skeleton h-6 w-28 rounded" />
        </div>
      ))}
    </div>
    <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3">
      <div className="ww-skeleton h-4 w-40 rounded" />
      <div className="ww-skeleton h-12 w-full rounded-xl" />
      <div className="ww-skeleton h-12 w-full rounded-xl" />
      <div className="ww-skeleton h-12 w-full rounded-xl" />
    </div>
  </div>
);
