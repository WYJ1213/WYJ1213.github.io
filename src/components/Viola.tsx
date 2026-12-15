"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

const query = "(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)";

function subscribe(update: () => void) {
  const media = matchMedia(query);
  media.addEventListener("change", update);
  return () => media.removeEventListener("change", update);
}

export function Viola() {
  const enabled = useSyncExternalStore(subscribe, () => matchMedia(query).matches, () => false);
  const ref = useRef<SVGSVGElement>(null);
  const [active, setActive] = useState(false);

  useEffect(() => {
    function gameChanged(event: Event) {
      const playing = (event as CustomEvent<{ active: boolean }>).detail?.active;
      if (typeof playing === "boolean") setActive(playing);
    }
    window.addEventListener("naval-game:active", gameChanged);
    return () => window.removeEventListener("naval-game:active", gameChanged);
  }, []);

  useEffect(() => {
    const svg = ref.current;
    if (!enabled || !svg) return;
    const style = svg.style;
    let frame = 0, x = -99, y = -99, targetX = x, targetY = y, angle = 18;

    function follow() {
      const dx = targetX - x, dy = targetY - y;
      x += dx * 0.18;
      y += dy * 0.18;
      const tilt = Math.max(-30, Math.min(30, dx * 1.6 + 18));
      angle += (tilt - angle) * 0.15;
      style.transform = `translate(${x}px, ${y}px) rotate(${angle}deg)`;
      frame = Math.hypot(dx, dy, angle - 18) > 0.01 ? requestAnimationFrame(follow) : 0;
    }
    function move(event: PointerEvent) {
      if (event.pointerType === "touch") return;
      targetX = event.clientX + 14;
      targetY = event.clientY + 16;
      style.opacity = "1";
      if (!frame) frame = requestAnimationFrame(follow);
    }
    function hide() { style.opacity = "0"; }

    window.addEventListener("pointermove", move);
    document.addEventListener("mouseleave", hide);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", move);
      document.removeEventListener("mouseleave", hide);
    };
  }, [enabled]);

  useEffect(() => {
    if (enabled !== matchMedia(query).matches) return;
    document.documentElement.dataset.jsReady = "true";
    return () => { delete document.documentElement.dataset.jsReady; };
  }, [enabled]);

  return !enabled ? null : (
    <svg data-viola data-game-active={active || undefined} ref={ref} viewBox="0 0 22 46" aria-hidden="true">
    <defs><linearGradient id="vw" x1="0" x2="1"><stop offset="0" stopColor="#B5652E"/><stop offset=".5" stopColor="#E39A55"/><stop offset="1" stopColor="#9A4F22"/></linearGradient></defs>
    <path d="M11 18c-3.6 0-6.2 1.6-6.2 4.4 0 1.6 1 2.4 1 3.6s-1.8 1.8-1.8 4.4c0 3.8 3 6.2 7 6.2s7-2.4 7-6.2c0-2.6-1.8-3.2-1.8-4.4s1-2 1-3.6C17.2 19.6 14.6 18 11 18z" fill="url(#vw)" stroke="#5A2C10" strokeWidth=".6"/>
    <path d="M8.2 27.2c.8.6.8 1.8 0 2.4M13.8 27.2c-.8.6-.8 1.8 0 2.4" stroke="#3A1A08" strokeWidth=".7" fill="none"/>
    <rect x="10.1" y="5" width="1.8" height="22" rx=".8" fill="#1B1B1B"/>
    <path d="M9.2 34.2h3.6" stroke="#1B1B1B" strokeWidth="1.4"/>
    <rect x="8.8" y="25.6" width="4.4" height=".9" fill="#E8D6B8"/>
    <path d="M10.2 18v16M11 18v16M11.8 18v16" stroke="#EDE6DA" strokeWidth=".25"/>
    <path d="M11 1.2c1.4 0 2 .8 2 1.8s-.8 1.4-.8 2.2H9.8c0-.8-.8-1.2-.8-2.2s.6-1.8 2-1.8z" fill="#8A4519"/>
    <path d="M2 12 20 40" stroke="#D9C8A4" strokeWidth=".8"/><path d="M1.6 11.4 3 13" stroke="#3A2414" strokeWidth="1.6"/>
    </svg>
  );
}
