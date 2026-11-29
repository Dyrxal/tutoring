import {useCallback} from "react";

const glowReach = 72;
const glowMedia = "(any-hover: hover) and (any-pointer: fine) and (prefers-reduced-motion: no-preference)";

export function useProximityGlow(enabled: boolean) {
 return useCallback((card: HTMLDivElement | null) => {
  if (!enabled || !card) return;

  const media = window.matchMedia(glowMedia);
  let listeners: AbortController | undefined;
  let pointer: {x: number; y: number} | undefined;
  let frame = 0;
  let glowing = false;

  const paint = () => {
   frame = 0;
   if (!pointer) return;
   const bounds = card.getBoundingClientRect();
   const dx = Math.max(bounds.left - pointer.x, pointer.x - bounds.right, 0);
   const dy = Math.max(bounds.top - pointer.y, pointer.y - bounds.bottom, 0);
   const opacity = 1 - Math.hypot(dx, dy) / glowReach;
   if (opacity <= 0) {
    if (glowing) card.style.removeProperty("--glow-opacity");
    glowing = false;
    return;
   }
   card.style.setProperty("--glow-x", `${pointer.x - bounds.left}px`);
   card.style.setProperty("--glow-y", `${pointer.y - bounds.top}px`);
   card.style.setProperty("--glow-opacity", opacity.toFixed(3));
   glowing = true;
  };

  function schedule() {
   if (pointer && !frame) frame = window.requestAnimationFrame(paint);
  }

  const clear = () => {
   pointer = undefined;
   if (frame) window.cancelAnimationFrame(frame);
   frame = 0;
   glowing = false;
   card.style.removeProperty("--glow-opacity");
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
   card.style.removeProperty("--glow-x");
   card.style.removeProperty("--glow-y");
  };
 }, [enabled]);
}
