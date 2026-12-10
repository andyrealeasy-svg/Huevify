import React from 'react';

interface SkeletonBlockProps {
  className?: string;
}

export const SkeletonBlock = ({ className = '' }: SkeletonBlockProps) => (
  <div aria-hidden="true" className={`skeleton-pulse rounded bg-zinc-800/80 ${className}`} />
);

interface SkeletonTrackRowsProps {
  count?: number;
}

export const SkeletonTrackRows = ({ count = 6 }: SkeletonTrackRowsProps) => (
  <div className="flex flex-col gap-1" role="status" aria-label="Loading tracks">
    {Array.from({ length: count }, (_, index) => (
      <div key={index} className="flex items-center gap-3 rounded-lg px-2 py-2.5">
        <SkeletonBlock className="h-4 w-5 shrink-0" />
        <SkeletonBlock className="h-11 w-11 shrink-0 rounded-md" />
        <div className="min-w-0 flex-1">
          <SkeletonBlock className="h-4 w-2/3 max-w-56" />
          <SkeletonBlock className="mt-2 h-3 w-1/3 max-w-32" />
        </div>
        <SkeletonBlock className="hidden h-3 w-16 shrink-0 md:block" />
        <SkeletonBlock className="hidden h-3 w-10 shrink-0 md:block" />
      </div>
    ))}
    <span className="sr-only">Loading tracks</span>
  </div>
);

interface SkeletonMediaCardsProps {
  count?: number;
  round?: boolean;
}

export const SkeletonMediaCards = ({ count = 5, round = false }: SkeletonMediaCardsProps) => (
  <div className="flex snap-x gap-4 overflow-x-auto pb-4 no-scrollbar md:grid md:grid-cols-4 md:overflow-visible lg:grid-cols-5">
    {Array.from({ length: count }, (_, index) => (
      <div key={index} className="w-[150px] shrink-0 snap-start p-3 md:w-auto md:p-4">
        <SkeletonBlock className={`mb-3 aspect-square w-full ${round ? 'rounded-full' : 'rounded-lg'}`} />
        <SkeletonBlock className="mb-2 h-4 w-3/4" />
        <SkeletonBlock className="h-3 w-1/2" />
      </div>
    ))}
    <span className="sr-only">Loading content</span>
  </div>
);

export const SkeletonFeatureCards = ({ count = 6 }: { count?: number }) => (
  <div className="grid grid-cols-2 gap-2.5 md:grid-cols-2 lg:grid-cols-3 md:gap-4">
    {Array.from({ length: count }, (_, index) => (
      <div key={index} className="flex h-14 md:h-20 items-center gap-2.5 md:gap-4 overflow-hidden rounded-xl bg-white/[0.04] p-2 md:p-3">
        <SkeletonBlock className="h-10 w-10 md:h-14 md:w-14 shrink-0 rounded-lg" />
        <div className="flex flex-1 flex-col gap-1.5 md:gap-2 min-w-0">
          <SkeletonBlock className="h-3.5 md:h-4 w-3/4" />
          <SkeletonBlock className="h-2.5 md:h-3 w-1/2 hidden md:block" />
        </div>
      </div>
    ))}
  </div>
);

export const LibraryLoadingScreen = () => (
  <div className="flex h-screen w-full flex-col bg-black text-white" role="status" aria-label="Loading library">
    <span className="sr-only">Loading Library...</span>
    <div className="flex min-h-0 flex-1">
      <aside className="hidden w-72 shrink-0 flex-col gap-4 border-r border-white/5 p-5 md:flex lg:w-80">
        <SkeletonBlock className="mb-4 h-8 w-36" />
        {Array.from({ length: 8 }, (_, index) => (
          <SkeletonBlock key={index} className="h-10 w-full rounded-lg" />
        ))}
      </aside>
      <main className="min-h-0 flex-1 overflow-hidden">
        <div className="h-full space-y-8 overflow-hidden p-4 pt-8 md:p-8">
          <SkeletonBlock className="h-8 w-48" />
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 3 }, (_, index) => (
              <SkeletonBlock key={index} className="h-20 w-full rounded-xl" />
            ))}
          </div>
          <section>
            <SkeletonBlock className="mb-4 h-7 w-56" />
            <SkeletonMediaCards count={5} />
          </section>
          <section>
            <SkeletonBlock className="mb-4 h-7 w-44" />
            <SkeletonTrackRows count={4} />
          </section>
        </div>
      </main>
    </div>
    <div className="flex h-20 items-center gap-4 border-t border-white/10 bg-zinc-950 px-4 md:h-[88px] md:px-6">
      <SkeletonBlock className="h-12 w-12 shrink-0 rounded-md" />
      <div className="hidden min-w-0 flex-1 flex-col gap-2 sm:flex">
        <SkeletonBlock className="h-4 w-40 max-w-full" />
        <SkeletonBlock className="h-3 w-24 max-w-full" />
      </div>
      <SkeletonBlock className="mx-auto hidden h-2 w-1/3 rounded-full md:block" />
      <SkeletonBlock className="h-8 w-24 shrink-0 rounded-full" />
    </div>
  </div>
);
