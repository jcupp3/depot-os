// Small motion effects for the shop: a foil shine sweep and a slight 3D tilt on product cards.
// Mouse: the card tilts toward the pointer and the shine follows it. Touch: one shine sweep on tap, no tilt.
// Reduced motion: no tilt and no sweep. The effect sets CSS variables directly, so it never re-renders the page.
import type { PointerEvent } from 'react';
import { prefersReducedMotion } from './BoxSpin';

const MAX_TILT = 6;

export function foil() {
  const onPointerMove = (e: PointerEvent<HTMLElement>) => {
    if (e.pointerType !== 'mouse' || prefersReducedMotion()) return;
    const el = e.currentTarget;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const y = (e.clientY - r.top) / r.height;
    el.style.setProperty('--rx', `${((0.5 - y) * MAX_TILT).toFixed(2)}deg`);
    el.style.setProperty('--ry', `${((x - 0.5) * MAX_TILT).toFixed(2)}deg`);
    el.style.setProperty('--mx', `${(x * 100).toFixed(1)}%`);
    el.classList.add('lit');
  };
  const onPointerLeave = (e: PointerEvent<HTMLElement>) => {
    const el = e.currentTarget;
    el.style.removeProperty('--rx');
    el.style.removeProperty('--ry');
    el.classList.remove('lit');
  };
  const onPointerDown = (e: PointerEvent<HTMLElement>) => {
    if (e.pointerType === 'mouse' || prefersReducedMotion()) return;
    const el = e.currentTarget;
    el.classList.remove('sweep');
    void el.offsetWidth; // restart the animation
    el.classList.add('sweep');
  };
  return { onPointerMove, onPointerLeave, onPointerDown };
}
