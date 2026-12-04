import { useLayoutEffect, useRef } from 'react';

/** Share a mounted sticky bar's actual height with CSS scroll offsets. */
export function useStickyHeight(property: '--topbar-height' | '--office-nav-height') {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const bar = ref.current;
    if (!bar) return;
    const rootStyle = bar.ownerDocument.documentElement.style;
    const measure = () => {
      const height = bar.getBoundingClientRect().height;
      if (height > 0) rootStyle.setProperty(property, `${height}px`);
    };
    measure();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    if (observer) observer.observe(bar, { box: 'border-box' });
    else window.addEventListener('resize', measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
      rootStyle.removeProperty(property);
    };
  }, [property]);
  return ref;
}
