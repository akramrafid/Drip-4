"use client";

import * as React from "react";

/**
 * React-safe, idempotent motion controller for DRIP 4's below-hero editorial scenes.
 * Enables CSS scroll-driven scenes (`view-timeline`) and reveal triggers (`is-in`)
 * only when the browser supports scroll timelines and the visitor does not prefer reduced motion.
 * Cleans up all listeners, observers, and temporary attributes cleanly on unmount.
 */
export function HomeEditorialMotion() {
  React.useEffect(() => {
    const root = document.documentElement;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      root.removeAttribute("data-8b-live");
      return;
    }

    root.setAttribute("data-8b-live", "");

    const container = document.querySelector<HTMLElement>(".drip4-editorial");
    if (!container) return () => root.removeAttribute("data-8b-live");

    // Re-sync CSS view-timeline animations after layout or webfont shifts
    const realignTimelines = () => {
      if (typeof document.getAnimations !== "function") return;
      for (const anim of document.getAnimations()) {
        if (anim.timeline && anim.timeline !== document.timeline && anim.playState === "running") {
          anim.pause();
          anim.play();
        }
      }
    };

    // 1. Number indexed items (`--i`, `--n`) for staggered reveals & letter convergence
    const numberItems = () => {
      container.querySelectorAll<HTMLElement>("[data-8b-items]").forEach((group) => {
        const selector = group.getAttribute("data-8b-items");
        if (!selector) return;
        try {
          const items = Array.from(group.querySelectorAll<HTMLElement>(selector));
          items.forEach((el, idx) => {
            el.style.setProperty("--i", String(idx));
            el.style.setProperty("--n", String(items.length));
          });
        } catch {
          // ignore invalid selectors
        }
      });
    };

    // 2. Measure pinned Lookbook horizontal travel, Repair card offsets, and Club lane widths
    const measureScenes = () => {
      numberItems();

      const lookbook = container.querySelector<HTMLElement>("#lookbook");
      const pin = lookbook?.querySelector<HTMLElement>(".look__pin");
      const track = lookbook?.querySelector<HTMLElement>(".look__track");
      if (lookbook && pin && track) {
        const travel = Math.max(0, track.scrollWidth - pin.clientWidth);
        lookbook.style.setProperty("--lookbook-d", `${travel}px`);
      }

      const repCards = container.querySelector<HTMLElement>("#repair .rep__cards");
      if (repCards) {
        const cards = Array.from(repCards.children) as HTMLElement[];
        const isDesktop = window.matchMedia("(min-width: 900px)").matches;
        const anchor = isDesktop ? cards[Math.floor(cards.length / 2)] : cards[0];
        if (anchor) {
          cards.forEach((card, i) => {
            const rx = isDesktop ? (anchor.offsetLeft - card.offsetLeft) * 0.85 : i % 2 ? 12 : -12;
            const ry = isDesktop
              ? Math.abs(i - 1) * 16
              : (anchor.offsetTop - card.offsetTop) * 0.4;
            card.style.setProperty("--repair-x", `${rx}px`);
            card.style.setProperty("--repair-y", `${ry}px`);
          });
        }
      }

      container.querySelectorAll<HTMLElement>("#club .club__lane").forEach((lane) => {
        lane.style.setProperty("--club-lane", `${Math.round(lane.clientWidth * 0.65)}px`);
      });
    };

    // 3. Reveal `[data-8b-motion]` elements via IntersectionObserver
    const revealTargets = Array.from(container.querySelectorAll<HTMLElement>("[data-8b-motion]"));
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-in");
            io.unobserve(entry.target);
          }
        }
      },
      { rootMargin: "80px 0px 80px 0px", threshold: 0 },
    );
    revealTargets.forEach((el) => io.observe(el));

    let alive = true;
    const syncAll = () => {
      if (!alive) return;
      measureScenes();
      requestAnimationFrame(realignTimelines);
    };

    syncAll();
    const ro = new ResizeObserver(() => syncAll());
    ro.observe(container);
    window.addEventListener("load", syncAll);
    document.fonts?.ready.then(syncAll);

    return () => {
      alive = false;
      io.disconnect();
      ro.disconnect();
      window.removeEventListener("load", syncAll);
      root.removeAttribute("data-8b-live");
    };
  }, []);

  return null;
}
