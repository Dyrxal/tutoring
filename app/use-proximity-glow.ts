import {useCallback} from "react";

const glowReach = 72;
const glowMedia = "(any-hover: hover) and (any-pointer: fine) and (prefers-reduced-motion: no-preference)";

export function useProximityGlow(enabled: boolean) {
 return useCallback((dashboard: HTMLDivElement | null) => {
  if (!enabled || !dashboard) return;

  const media = window.matchMedia(glowMedia);
  let listeners: AbortController | undefined;
  let pointer: {x: number; y: number} | undefined;
  let frame = 0;
  let glowing = new Set<HTMLElement>();

  const paint = () => {
   frame = 0;
   if (!pointer) return;
   const nearby: {card: HTMLElement; x: number; y: number; opacity: number}[] = [];
   // Read all bounds before changing any styles, once per animation frame.
   for (const card of dashboard.querySelectorAll<HTMLElement>("[data-proximity-glow]")) {
    const bounds = card.getBoundingClientRect();
    const dx = Math.max(bounds.left - pointer.x, pointer.x - bounds.right, 0);
    const dy = Math.max(bounds.top - pointer.y, pointer.y - bounds.bottom, 0);
    const opacity = 1 - Math.hypot(dx, dy) / glowReach;
    if (opacity > 0) nearby.push({card, x: pointer.x - bounds.left, y: pointer.y - bounds.top, opacity});
   }
   const next = new Set<HTMLElement>();
   for (const {card,x,y,opacity} of nearby) {
    card.style.setProperty("--glow-x", `${x}px`);
    card.style.setProperty("--glow-y", `${y}px`);
    card.style.setProperty("--glow-opacity", opacity.toFixed(3));
    next.add(card);
   }
   for (const card of glowing) {
    if (!next.has(card)) card.style.removeProperty("--glow-opacity");
   }
   glowing = next;
  };

  function schedule() {
   if (pointer && !frame) frame = window.requestAnimationFrame(paint);
  }

  const clear = () => {
   pointer = undefined;
   if (frame) window.cancelAnimationFrame(frame);
   frame = 0;
   for (const card of glowing) card.style.removeProperty("--glow-opacity");
   glowing.clear();
  };

  function move(event: PointerEvent) {
   if (event.pointerType !== "mouse") {
    clear();
    return;
   }
   pointer = {x: event.clientX, y: event.clientY};
   schedule();
  }

  function leave(event: PointerEvent) {
   if (!event.relatedTarget) clear();
  }

  function updateListeners() {
   listeners?.abort();
   clear();
   if (!media.matches) return;
   listeners = new AbortController();
   const options = {signal: listeners.signal, passive: true};
   window.addEventListener("pointermove", move, options);
   window.addEventListener("pointerout", leave, options);
   window.addEventListener("pointercancel", clear, options);
   window.addEventListener("blur", clear, options);
   window.addEventListener("scroll", schedule, {...options, capture: true});
   window.addEventListener("resize", schedule, options);
  }

  updateListeners();
  media.addEventListener("change", updateListeners);
  return () => {
   media.removeEventListener("change", updateListeners);
   listeners?.abort();
   clear();
   for (const card of dashboard.querySelectorAll<HTMLElement>("[data-proximity-glow]")) {
    card.style.removeProperty("--glow-x");
    card.style.removeProperty("--glow-y");
   }
  };
 }, [enabled]);
}
