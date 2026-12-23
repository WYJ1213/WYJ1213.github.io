"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { createRadar } from "@/lib/radar";
import { exposedText } from "@/lib/exposedText";

export function Radar() {
  const ref = useRef<HTMLCanvasElement>(null);
  const pathname = usePathname();
  const texts = useRef<Set<Element>>(new Set());
  const redraw = useRef<() => void>(() => {});

  useEffect(() => {
    const canvas = ref.current!;
    const context = canvas.getContext("2d");
    if (!context) return;
    const render = createRadar(context);
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    let active = false;
    let frame = 0, frames = 0, previous = 0;

    function draw(time: number) {
      const width = window.innerWidth, height = window.innerHeight;
      const ratio = Math.min(2, window.devicePixelRatio);
      const w = Math.floor(width * ratio), h = Math.floor(height * ratio);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      context!.setTransform(ratio, 0, 0, ratio, 0, 0);
      const port = document.querySelector("[data-porthole]")?.getBoundingClientRect();
      const x = width < 820 ? width / 2 : port ? port.left + port.width / 2 : width * 0.72;
      const y = height * (width < 820 ? 0.45 : 0.5);
      const cy = width >= 820 && port ? Math.max(y, port.top + port.height / 2) : y;
      const dt = previous ? Math.min(0.05, Math.max(0, time - previous) / 1000) : 0;
      previous = time;
      const boxes: DOMRect[] = [];
      for (const el of texts.current) {
        if (el.isConnected) boxes.push(el.getBoundingClientRect());
        else texts.current.delete(el);
      }
      render(width, height, x, cy, motion.matches, dt, boxes);
      canvas.dataset.cx = String(Math.round(x));
      canvas.dataset.cy = String(Math.round(cy));
      canvas.dataset.frames = String(++frames);
      if (!motion.matches) frame = requestAnimationFrame(draw);
    }

    function refresh() {
      cancelAnimationFrame(frame);
      previous = 0;
      if (active || document.visibilityState === "hidden") {
        canvas.dataset.state = "paused";
        return;
      }
      canvas.dataset.state = motion.matches ? "static" : "running";
      draw(performance.now());
    }
    function viewportChanged() {
      if (!active && motion.matches && document.visibilityState !== "hidden") draw(performance.now());
    }
    function gameChanged(event: Event) {
      const playing = (event as CustomEvent<{ active: boolean }>).detail?.active;
      if (typeof playing !== "boolean") return;
      active = playing;
      refresh();
    }
    redraw.current = refresh;
    window.addEventListener("naval-game:active", gameChanged);
    window.addEventListener("resize", viewportChanged);
    window.addEventListener("scroll", viewportChanged, { passive: true });
    motion.addEventListener("change", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("naval-game:active", gameChanged);
      window.removeEventListener("resize", viewportChanged);
      window.removeEventListener("scroll", viewportChanged);
      motion.removeEventListener("change", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  useEffect(() => {
    texts.current = exposedText();
    redraw.current();
    // Static frames have no animation loop to pick up a late font swap.
    if (document.fonts.status !== "loading") return;
    let cancelled = false;
    void document.fonts.ready.then(() => {
      if (!cancelled && matchMedia("(prefers-reduced-motion: reduce)").matches) redraw.current();
    });
    return () => { cancelled = true; };
  }, [pathname]);

  useEffect(() => {
    const canvas = ref.current!;
    const hero = document.getElementById("hero");
    if (pathname !== "/" || !hero) return;
    const observer = new IntersectionObserver(entries => {
      const entry = entries[entries.length - 1];
      if (!entry) return;
      canvas.classList.toggle("past-hero", !entry.isIntersecting && entry.boundingClientRect.bottom <= 0);
    });
    observer.observe(hero);
    return () => {
      observer.disconnect();
      canvas.classList.remove("past-hero");
    };
  }, [pathname]);
  return <canvas data-radar aria-hidden="true" ref={ref} />;
}
