import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

export function useInfinitePagination<T>(
  items: T[],
  pageSize = 25,
  resetKey?: string
) {
  const [limit, setLimit] = useState<number>(pageSize);
  const observerRef = useRef<IntersectionObserver | null>(null);
  const prevResetKeyRef = useRef<string | undefined>(resetKey);

  useEffect(() => {
    if (prevResetKeyRef.current !== resetKey) {
      prevResetKeyRef.current = resetKey;
      setLimit(pageSize);
    }
  }, [resetKey, pageSize]);

  useEffect(() => {
    if (items.length <= pageSize && limit !== pageSize) {
      setLimit(pageSize);
    }
  }, [items.length, pageSize, limit]);

  const loadMore = useCallback(() => {
    setLimit((prev) => (prev >= items.length ? prev : Math.min(items.length, prev + pageSize)));
  }, [items.length, pageSize]);

  const sentinelRef = useCallback(
    (node: HTMLElement | null) => {
      if (observerRef.current) {
        observerRef.current.disconnect();
        observerRef.current = null;
      }
      if (!node || limit >= items.length) return;

      if (typeof IntersectionObserver !== 'undefined') {
        observerRef.current = new IntersectionObserver(
          (entries) => {
            if (entries.some((entry) => entry.isIntersecting)) {
              loadMore();
            }
          },
          { rootMargin: '280px 0px' }
        );
        observerRef.current.observe(node);
      }
    },
    [limit, items.length, loadMore]
  );

  useEffect(() => {
    return () => {
      observerRef.current?.disconnect();
    };
  }, []);

  const visibleItems = useMemo(() => items.slice(0, limit), [items, limit]);
  const hasMore = limit < items.length;

  return {
    visibleItems,
    hasMore,
    totalCount: items.length,
    visibleCount: visibleItems.length,
    loadMore,
    sentinelRef,
  };
}
