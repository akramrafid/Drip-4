"use client";

import * as React from "react";

const SCROLL_KEYS = new Set([
  "ArrowUp",
  "ArrowDown",
  "PageUp",
  "PageDown",
  "Home",
  "End",
  " ",
]);

/**
 * Checks whether an element or any ancestor inside the document has its own
 * vertical scroll container that can still consume the wheel gesture.
 */
function hasScrollableAncestor(target: EventTarget | null, deltaY: number): boolean {
  let node = target instanceof Element ? target : null;
  while (node && node !== document.body && node !== document.documentElement) {
    if (
      node.matches(
        '[role="dialog"], [aria-modal="true"], [data-smooth-scroll-ignore], select, textarea',
      )
    ) {
      return true;
    }
    const style = window.getComputedStyle(node);
    const overflowY = style.overflowY;
    if (
      (overflowY === "auto" || overflowY === "scroll" || overflowY === "overlay") &&
      node.scrollHeight > node.clientHeight + 1
    ) {
      const canScrollDown = deltaY > 0 && node.scrollTop + node.clientHeight < node.scrollHeight - 1;
      const canScrollUp = deltaY < 0 && node.scrollTop > 1;
      if (canScrollDown || canScrollUp) return true;
    }
    node = node.parentElement;
  }
  return false;
}

function isBodyScrollLocked(): boolean {
  if (document.body.style.overflow === "hidden") return true;
  if (document.documentElement.style.overflow === "hidden") return true;
  const bodyOverflow = window.getComputedStyle(document.body).overflowY;
  return bodyOverflow === "hidden";
}

/**
 * Lightweight, frame-rate-independent inertial smooth scroll for storefront pages.
 * - Uses exponential damping (`1 - exp(-k * dt)`) so 60Hz, 120Hz, and 144Hz displays feel identical.
 * - Automatically yields to `/admin`, reduced-motion preferences, touch devices,
 *   open modals/dialogs, body scroll locks, nested scrollable areas, and keyboard/scrollbar gestures.
 */
export function SmoothScroll() {
  React.useEffect(() => {
    const reducedMq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const fineMq = window.matchMedia("(pointer: fine)");

    let target = window.scrollY;
    let current = window.scrollY;
    let lastTime = 0;
    let rafId = 0;
    let running = false;
    let activePath = window.location.pathname;

    const maxScroll = () =>
      Math.max(0, document.documentElement.scrollHeight - window.innerHeight);

    const stop = () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      running = false;
    };

    const canRun = () =>
      !reducedMq.matches &&
      fineMq.matches &&
      !window.location.pathname.startsWith("/admin");

    const step = (now: number) => {
      if (!canRun() || window.location.pathname !== activePath || isBodyScrollLocked()) {
        stop();
        return;
      }

      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      // Smooth, responsive Lenis/STRADE-inspired exponential glide
      const alpha = 1 - Math.exp(-7.2 * dt);
      current += (target - current) * alpha;

      if (Math.abs(target - current) < 0.45) {
        current = target;
      }

      window.scrollTo({ top: current, behavior: "instant" });

      if (current !== target) {
        rafId = requestAnimationFrame(step);
      } else {
        rafId = 0;
        running = false;
      }
    };

    const kickTo = (nextTarget: number) => {
      activePath = window.location.pathname;
      if (!running) {
        current = window.scrollY;
        target = current;
      }
      target = Math.max(0, Math.min(maxScroll(), nextTarget));
      if (!running && Math.abs(target - current) >= 0.5) {
        running = true;
        lastTime = performance.now();
        rafId = requestAnimationFrame(step);
      }
    };

    const onWheel = (event: WheelEvent) => {
      if (!canRun()) return;
      if (
        event.defaultPrevented ||
        event.ctrlKey ||
        event.metaKey ||
        Math.abs(event.deltaX) > Math.abs(event.deltaY) ||
        isBodyScrollLocked() ||
        hasScrollableAncestor(event.target, event.deltaY)
      ) {
        return;
      }

      if (window.location.pathname !== activePath) {
        stop();
        activePath = window.location.pathname;
      }

      event.preventDefault();
      const unit =
        event.deltaMode === 1 ? 40 : event.deltaMode === 2 ? window.innerHeight : 1;
      const base = running ? target : window.scrollY;
      kickTo(base + event.deltaY * unit * 0.92);
    };

    // Smoothly glide same-page #anchor links using the same curve
    const onAnchorClick = (event: MouseEvent) => {
      if (!canRun() || event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor =
        event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href^="#"]') : null;
      if (!anchor) return;

      const hash = anchor.getAttribute("href");
      if (!hash || hash === "#") return;
      const dest = document.getElementById(hash.slice(1));
      if (!dest) return;

      event.preventDefault();
      const headerOffset = hash === "#top" ? 0 : 72;
      const destTop = dest.getBoundingClientRect().top + window.scrollY - headerOffset;
      kickTo(destTop);
      if (window.history?.pushState) {
        window.history.pushState(null, "", hash);
      }
    };

    // Yield immediately to keyboard, touch, scrollbar drags, or browser navigation
    const onKeyDown = (event: KeyboardEvent) => {
      if (running && SCROLL_KEYS.has(event.key)) stop();
    };
    const onPointerDown = (event: PointerEvent) => {
      // Stop glide when user clicks the viewport scrollbar track/thumb
      if (running && event.clientX >= document.documentElement.clientWidth - 2) {
        stop();
      }
    };
    const onTouchStart = () => stop();
    const onPopState = () => stop();
    const onMediaChange = () => {
      if (!canRun()) stop();
    };

    window.addEventListener("wheel", onWheel, { passive: false });
    document.addEventListener("click", onAnchorClick);
    window.addEventListener("keydown", onKeyDown, { passive: true });
    window.addEventListener("pointerdown", onPointerDown, { passive: true });
    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("popstate", onPopState);
    reducedMq.addEventListener("change", onMediaChange);
    fineMq.addEventListener("change", onMediaChange);

    return () => {
      stop();
      window.removeEventListener("wheel", onWheel);
      document.removeEventListener("click", onAnchorClick);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("popstate", onPopState);
      reducedMq.removeEventListener("change", onMediaChange);
      fineMq.removeEventListener("change", onMediaChange);
    };
  }, []);

  return null;
}
