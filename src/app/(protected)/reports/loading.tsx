import { ViewTransition } from "react";

// Shaped like the report: period toolbar, then the sheet (masthead, title,
// headline figures, member table, group breakdown).
export default function ReportsLoading() {
  return (
    <ViewTransition exit="slide-down">
      <main className="mx-auto w-full max-w-[920px] px-5 sm:px-8 py-8 sm:py-10" aria-busy="true">
        <span role="status" className="sr-only">
          Loading report…
        </span>

        {/* Toolbar: period presets + Save as PDF */}
        <div className="flex flex-wrap items-center gap-2">
          {[64, 72, 80, 72, 88].map((w, i) => (
            <div key={i} className="skeleton h-8 rounded-full" style={{ width: w }} />
          ))}
          <div className="skeleton ml-auto h-9 w-32 rounded-xl" />
        </div>

        <div className="mt-6 rounded-2xl border border-[var(--rule)] p-6 sm:p-10">
          {/* Masthead */}
          <div className="flex items-center justify-between">
            <div className="skeleton h-6 w-28" />
            <div className="skeleton h-4 w-40" />
          </div>

          {/* Title block */}
          <div className="mt-10 space-y-3">
            <div className="skeleton h-3 w-24" />
            <div className="skeleton h-10 w-3/4" />
            <div className="skeleton h-4 w-full" />
            <div className="skeleton h-4 w-5/6" />
          </div>

          {/* Headline figures */}
          <div className="mt-10 grid grid-cols-2 gap-4 sm:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="space-y-2">
                <div className="skeleton h-3 w-20" />
                <div className="skeleton h-8 w-28" />
              </div>
            ))}
          </div>

          {/* Members table */}
          <div className="mt-12 space-y-3">
            <div className="skeleton h-5 w-40" />
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="flex items-center gap-4">
                <div className="skeleton h-8 w-8 rounded-full" />
                <div className="skeleton h-4 flex-1" />
                <div className="skeleton h-4 w-20" />
              </div>
            ))}
          </div>

          {/* Group breakdown */}
          <div className="mt-12 space-y-3">
            <div className="skeleton h-5 w-36" />
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="skeleton h-24 rounded-xl" />
              <div className="skeleton h-24 rounded-xl" />
            </div>
          </div>
        </div>
      </main>
    </ViewTransition>
  );
}
