"use client";

import { useEffect, useRef } from "react";
import { site } from "@/content/site";

const { word, signals, lighthouse } = site.contactPage;
const unit = 170;

export function Lighthouse() {
  const lamp = useRef<SVGSVGElement>(null);
  const letters = useRef<HTMLDivElement>(null);
  const code = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    const light = lamp.current!;
    const output = code.current!;
    const cells = Array.from(letters.current!.querySelectorAll("span"));
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    let timer: number;

    function start() {
      clearTimeout(timer);
      if (document.visibilityState === "hidden") return;
      if (motion.matches) {
        light.dataset.lit = "false";
        cells.forEach(cell => cell.dataset.state = "done");
        output.textContent = signals.join(" ");
        return;
      }

      let letter = 0;
      let symbol = 0;
      function illuminate() {
        if (!letter && !symbol) cells.forEach(cell => delete cell.dataset.state);
        cells[letter].dataset.state = "current";
        const sequence = signals[letter];
        output.textContent = sequence.slice(0, symbol + 1).split("").join(" ");
        light.dataset.lit = "true";
        timer = window.setTimeout(extinguish, unit * (sequence[symbol] === "•" ? 1 : 3));
      }
      function extinguish() {
        light.dataset.lit = "false";
        let gap = 1;
        if (++symbol === signals[letter].length) {
          cells[letter].dataset.state = "done";
          symbol = 0;
          letter = (letter + 1) % signals.length;
          gap = letter ? 3 : 12;
          if (!letter) output.textContent = "";
        }
        timer = window.setTimeout(illuminate, gap * unit);
      }
      illuminate();
    }

    start();
    motion.addEventListener("change", start);
    document.addEventListener("visibilitychange", start);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", start);
      motion.removeEventListener("change", start);
    };
  }, []);

  return (
    <div className="lamp">
      <svg aria-hidden="true" viewBox="0 0 300 220" data-lighthouse data-lit="false" ref={lamp} width="300" height="220">
      <defs>
      <radialGradient id="lg"><stop offset="0" stopColor="#FFFBEA"/><stop offset=".6" stopColor="#FFE9A8"/><stop offset="1" stopColor="#E8B84A"/></radialGradient>
      <linearGradient id="bmL" x1="1" x2="0"><stop offset="0" stopColor="#FFF3C8" stopOpacity=".9"/><stop offset="1" stopColor="#FFF3C8" stopOpacity="0"/></linearGradient>
      <linearGradient id="bmR" x1="0" x2="1"><stop offset="0" stopColor="#FFF3C8" stopOpacity=".9"/><stop offset="1" stopColor="#FFF3C8" stopOpacity="0"/></linearGradient>
      <clipPath id="tw"><path d="M132 78h36l10 112h-56z"/></clipPath>
      </defs>
      <g id="beam" opacity="0"><path d="M140 52L0 22v64z" fill="url(#bmL)"/><path d="M160 52L300 22v64z" fill="url(#bmR)"/></g>
      <circle id="glow" cx="150" cy="52" r="22" fill="#FFE9A8" opacity="0"/>
      <path d="M134 34q16-16 32 0z" fill="#2E4D6B" stroke="#7FD3FF" strokeWidth="2"/><path d="M150 18v-6" stroke="#7FD3FF" strokeWidth="2"/><circle cx="150" cy="11" r="2.5" fill="#7FD3FF"/>
      <rect x="138" y="36" width="24" height="32" rx="3" fill="#0E2236" stroke="#7FD3FF" strokeWidth="2"/>
      <rect id="bulb" x="141" y="40" width="18" height="24" rx="2" fill="#16304A"/>
      <path d="M150 36v32M138 52h24" stroke="#7FD3FF66" strokeWidth="1"/>
      <path d="M128 68h44v8h-44z" fill="#18324A" stroke="#7FD3FF" strokeWidth="2"/>
      <path d="M130 68v-6M136 68v-6M142 68v-6M158 68v-6M164 68v-6M170 68v-6M128 62h44" stroke="#7FD3FF" strokeWidth="1.5"/>
      <g clipPath="url(#tw)"><rect x="120" y="76" width="70" height="120" fill="#16304A"/>
      <rect x="120" y="96" width="70" height="18" fill="#2F7FC1" opacity=".85"/><rect x="120" y="134" width="70" height="18" fill="#2F7FC1" opacity=".85"/><rect x="120" y="172" width="70" height="18" fill="#2F7FC1" opacity=".85"/></g>
      <path d="M132 78h36l10 112h-56z" fill="none" stroke="#7FD3FF" strokeWidth="2"/>
      <rect x="144" y="118" width="12" height="12" rx="6" fill="#0E2236" stroke="#7FD3FF" strokeWidth="1.5"/>
      <path d="M141 190v-14a9 9 0 0 1 18 0v14" fill="#0E2236" stroke="#7FD3FF" strokeWidth="1.5"/>
      <path d="M96 196q14-12 30-6l20 4 30-2q20-6 34 4z" fill="#1E3A56" stroke="#7FD3FF" strokeWidth="1.5"/>
      <path className="wv" d="M40 206q12-6 24 0t24 0t24 0t24 0t24 0t24 0t24 0t24 0t24 0" fill="none" stroke="#7FD3FF" strokeWidth="2" strokeLinecap="round"/>
      <path className="wv w2" d="M60 214q12-6 24 0t24 0t24 0t24 0t24 0t24 0t24 0t24 0" fill="none" stroke="#3FB8FF88" strokeWidth="1.5" strokeLinecap="round"/>
      </svg>
      <div className="word" aria-hidden="true" ref={letters}>
        {word.split("").map((letter, i) => <span key={i} data-morse-letter data-state="done">{letter}</span>)}
      </div>
      <p data-morse-code aria-hidden="true" className="morse" ref={code}>{signals.join(" ")}</p>
      <p className="mcap">{lighthouse}</p>
    </div>
  );
}
