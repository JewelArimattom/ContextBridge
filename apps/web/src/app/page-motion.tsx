"use client";

import { useEffect } from "react";

export function lightMotionDevice() {
  const device = navigator as Navigator & {
    deviceMemory?: number;
    connection?: { saveData?: boolean };
  };
  return device.hardwareConcurrency <= 4 || (device.deviceMemory ?? Infinity) <= 4 ||
    device.connection?.saveData === true;
}

const entrances = [
  ["main h2, .foot-main h2", "translateY(24px)"],
  [".paper, .popup-preview", "translateY(24px) scale(.955)"],
  [".steps > div, .setup > div > p, .install-actions, .foot-download", "translateX(-22px)"],
  [".questions details, .setup li", "translateX(22px)"],
  [".signature", "translateY(16px) scale(.92)"],
  [".foot-base", "translateY(12px)"],
] as const;

export function PageMotion() {
  useEffect(() => {
    if (lightMotionDevice() || !window.IntersectionObserver || !Element.prototype.animate) return;
    const motion = matchMedia("(prefers-reduced-motion: no-preference)");
    const desktop = matchMedia("(min-width: 900px)");
    const main = document.querySelector("main")!;
    const active = new Map<Element, Animation>();
    const targets = new Map<Element, string>();
    for (const [selector, transform] of entrances) {
      document.querySelectorAll(selector).forEach(node => targets.set(node, transform));
    }

    // The page is fully visible before hydration. Only animate a first entry
    // from below the fold, never an anchored or keyboard-focused control.
    const observer = new IntersectionObserver(entries => {
      const delays = new Map<Element | null, number>();
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const node = entry.target;
        observer.unobserve(node);
        const start = targets.get(node);
        targets.delete(node);
        if (!start || !motion.matches || entry.boundingClientRect.top < 0 ||
            node.closest(":target:not(#top)") || node.matches(":focus-within")) continue;
        const delay = delays.get(node.parentElement) ?? 0;
        delays.set(node.parentElement, Math.min(165, delay + 55));
        const animation = node.animate([
          { transform: desktop.matches ? start : "translateY(12px)" },
          { transform: "none" },
        ], {
          duration: desktop.matches ? 760 : 440, delay, fill: "backwards",
          easing: "cubic-bezier(.16, 1, .3, 1)",
        });
        active.set(node, animation);
        animation.onfinish = animation.oncancel = () => active.delete(node);
      }
    });
    function sync() {
      main.toggleAttribute("data-scroll-motion", motion.matches);
      if (motion.matches) targets.forEach((_, node) => observer.observe(node));
      else {
        observer.disconnect();
        active.forEach(animation => animation.cancel());
      }
    }
    function focus(event: FocusEvent) {
      active.forEach((animation, node) => {
        if (node.contains(event.target as Node)) animation.cancel();
      });
    }
    sync();
    motion.addEventListener("change", sync);
    document.addEventListener("focusin", focus);
    return () => {
      observer.disconnect();
      active.forEach(animation => animation.cancel());
      main.removeAttribute("data-scroll-motion");
      motion.removeEventListener("change", sync);
      document.removeEventListener("focusin", focus);
    };
  }, []);
  return null;
}
