import { useEffect, useState } from 'react';

/** The part of the window the on-screen keyboard leaves free: it covers the page instead of making it shorter. */
export function useVisibleArea() {
  const [area, setArea] = useState<{ bottom: number; height: number } | null>(null);
  useEffect(() => {
    const v = window.visualViewport;
    if (!v) return;
    const measure = () => {
      const next = { bottom: Math.max(0, document.documentElement.clientHeight - v.height - v.offsetTop), height: v.height };
      setArea((now) => (now?.bottom === next.bottom && now.height === next.height ? now : next));
    };
    measure();
    v.addEventListener('resize', measure);
    v.addEventListener('scroll', measure);
    return () => {
      v.removeEventListener('resize', measure);
      v.removeEventListener('scroll', measure);
    };
  }, []);
  return area;
}
