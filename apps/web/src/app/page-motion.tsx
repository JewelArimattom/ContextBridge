"use client";

import { useEffect } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

// Animate each element only when it arrives. Nothing waits hidden for JS.
const entrances = [
  { selector: ".paper", start: { scale: .955, y: 24 } },
  { selector: "main h2, .foot-main h2", start: { y: 24 } },
  { selector: ".steps > div, .setup > div, .foot-download", start: { x: -22 } },
  { selector: ".questions details, .setup li", start: { x: 22 } },
  { selector: ".signature", start: { scale: .92, y: 16 } },
  { selector: ".foot-base", start: { y: 12 } },
];

export function PageMotion() {
  useEffect(() => {
    gsap.registerPlugin(ScrollTrigger);
    const media = gsap.matchMedia();
    media.add("(prefers-reduced-motion: no-preference)", (context) => {
      // Grow the preview as it comes into view without pinning the controls.
      const preview = document.querySelector(".app-frame");
      if (preview) {
        gsap.from(preview, {
          scale: .965, ease: "none",
          scrollTrigger: {
            trigger: ".hero__window", start: "top 62%", end: "top 18%",
            scrub: true, invalidateOnRefresh: true,
          },
        });
      }
      const observers = entrances.map(({selector, start}) => {
        const observer = new IntersectionObserver((entries) => {
          const entering = entries.filter(entry => entry.isIntersecting).map(entry => entry.target);
          if (!entering.length) return;
          entering.forEach(node => observer.unobserve(node));
          const targets = entering.filter(node => !node.matches(":focus-within"));
          if (!targets.length) return;
          context.add(() => {
            gsap.from(targets, {
              ...start, duration: .78, ease: "power3.out", stagger: .055,
              clearProps: "transform",
            });
          });
        });
        document.querySelectorAll(selector).forEach(node => observer.observe(node));
        return observer;
      });
      return () => observers.forEach(observer => observer.disconnect());
    });
    return () => media.revert();
  }, []);
  return null;
}
