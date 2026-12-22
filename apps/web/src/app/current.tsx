"use client";

import { useEffect, useRef, useState } from "react";

export function Current({footer=false}:{footer?:boolean}) {
  const layer = useRef<HTMLDivElement>(null);
  const [paused, setPaused] = useState(true);

  useEffect(() => {
    const node = layer.current!;
    const device = navigator as Navigator & { deviceMemory?: number };
    setPaused(navigator.hardwareConcurrency <= 4 || (device.deviceMemory ?? Infinity) <= 4);
    const observer = new IntersectionObserver(([entry]) => {
      node.classList.toggle("in-view", entry.isIntersecting);
    });
    observer.observe(node.parentElement!);
    return () => observer.disconnect();
  }, []);

  return <>
    <button className="current-toggle" type="button" aria-label={`${paused ? "Play" : "Pause"} ${footer ? "footer" : "hero"} animation`} onClick={() => setPaused(!paused)}>
      <svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="currentColor">
        <path d={paused ? "M4 2v12l10-6Z" : "M3 2h4v12H3zM9 2h4v12H9z"}/>
      </svg>
    </button>
    <div ref={layer} data-paused={paused} className={footer ? "footer-current" : "current"} aria-hidden="true">
      <svg viewBox="0 0 1400 600" preserveAspectRatio="none" fill="none" stroke="white">
        {Array.from({length:footer ? 30 : 44}, (_, i) =>
          <path key={i} strokeOpacity={footer ? .19 : .12 + i * .006}
            d={footer
              ? `M0 ${80+i*12} C530 ${860-i*15} 810 ${-160+i*7} 1400 ${75+i*14}`
              : `M0 ${115+i*10} C350 ${-290+i*12} 840 ${650+i*9} 1400 ${-100+i*8}`}/>)}
      </svg>
    </div>
  </>;
}
