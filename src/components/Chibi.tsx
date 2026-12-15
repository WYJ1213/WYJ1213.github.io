"use client";

import NextImage from "next/image";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { site } from "@/content/site";
import { pickAction, type Action } from "@/lib/chibiAction";
import { Hand } from "./Artwork";

const { roles, directory, bubbles, symbols, salute, sleep } = site.chibi;
type Props = { role: keyof typeof roles; base?: "base" | "binoculars" | "helm"; eager?: boolean };
type Playback = { action: Action | "launch"; bubble?: string; pops?: string[] };
const poseFor: Partial<Record<Playback["action"], string>> = {
  wave: "wave", fan: "fan", salute: "salute", sleep: "sleepy", jump: "cheer", talk: "cheer",
};

function Fan() {
  return (
    <svg aria-hidden="true" data-chibi-overlay="fan" className="fan" viewBox="0 0 74 44">
      <path d="M3 30A36 36 0 0 1 71 30L37 42z" fill="#0F2236" stroke="#9FE3FF" />
      {Array.from({ length: 9 }, (_, i) => (
        <path key={i} d="M37 42V6" transform={`rotate(${(i - 4) * 17.5} 37 42)`} stroke="#7FD3FF" strokeWidth=".8" />
      ))}
      <path d="M8 26A30 30 0 0 1 66 26" stroke="#9FE3FF" strokeWidth="1.2" fill="none" />
      <circle cx="37" cy="42" r="2.4" fill="#9FE3FF" />
    </svg>
  );
}

function Launch() {
  return [0, 1, 2].map(i => (
    <svg key={i} data-chibi-plane aria-hidden="true" viewBox="-7 -7 14 14" fill="#9FE3FF"
      style={{ animationDelay: i * 150 + "ms", left: 20 + i * 24 + "%" }}>
      <g transform="rotate(-40)">
        <ellipse rx="5.5" ry="1.3" />
        <path d="M1.8 0L-.8 -6H-2.2L-1 0 -2.2 6H-.8ZM-4 0L-5.6 -2.6H-6.4L-5.6 0 -6.4 2.6H-5.6Z" />
      </g>
    </svg>
  ));
}

function sample(options: readonly string[]) {
  return options[Math.floor(Math.random() * options.length)];
}

const carrierQuery = "(min-width: 1024px)";
function subscribeCarrier(update: () => void) {
  const media = matchMedia(carrierQuery);
  media.addEventListener("change", update);
  return () => media.removeEventListener("change", update);
}

export function Carrier() {
  const visible = useSyncExternalStore(subscribeCarrier, () => matchMedia(carrierQuery).matches, () => false);
  return visible ? <Chibi role="carrier" eager /> : null;
}

const prefetched = new Set<Props["role"]>();

export function Chibi({ role, base = "base", eager = false }: Props) {
  const [playback, setPlayback] = useState<Playback | null>(null);
  const last = useRef<Action | null>(null);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  function preloadPoses() {
    if (prefetched.has(role)) return;
    prefetched.add(role);
    for (const pose of roles[role].poses) {
      const image = new Image();
      image.src = `${directory}${role}-${pose}.png`;
    }
  }

  function play() {
    if (timer.current !== undefined) return;
    const action = role === "carrier" ? "launch"
      : role === "captain" ? pickAction(last.current, Math.random(), ["fan"])
      : pickAction(last.current, Math.random());
    if (action !== "launch") last.current = action;
    setPlayback({
      action,
      bubble: action === "salute" ? salute : action === "talk" ? sample(bubbles) : undefined,
      pops: action === "pop" ? Array.from({ length: 4 }, () => sample(symbols)) : undefined,
    });
    timer.current = window.setTimeout(() => {
      timer.current = undefined;
      setPlayback(null);
    }, 1700);
  }

  const action = playback?.action;
  const pose = action && poseFor[action];
  const poses: readonly string[] = roles[role].poses;
  const usePose = pose && poses.includes(pose);
  const src = `${directory}${role}-${usePose ? pose : base}.png`;

  return (
    <button type="button" className="chibi" data-chibi={role} data-base={base}
      onMouseEnter={preloadPoses} onFocus={preloadPoses}
      data-action={action} aria-label={roles[role].label} onClick={play}>
      <span aria-hidden="true" className="chibi-ring" />
      <span data-chibi-figure>
        <NextImage src={src} alt="" width={512} height={512}
          loading={eager ? "eager" : "lazy"} />
      </span>
      {!usePose && action === "wave" && <Hand />}
      {!usePose && action === "fan" && <Fan />}
      {playback?.bubble && <span data-chibi-bubble className="bubble">{playback.bubble}</span>}
      {playback?.pops?.map((symbol, i) => (
        <span key={i} data-chibi-pop className="pop" style={{ left: 14 + 24 * i + "%", animationDelay: i * 120 + "ms" }}>
          {symbol}
        </span>
      ))}
      {action === "sleep" && <span className="zz" data-chibi-zz>{sleep}</span>}
      {action === "launch" && <Launch />}
    </button>
  );
}
