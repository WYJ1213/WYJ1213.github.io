"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLayoutEffect, useRef } from "react";
import { site } from "@/content/site";
import { Crest } from "./Artwork";

const REVEAL_DISTANCE = 24;

export function Navigation() {
  const path = usePathname().replace(/\/$/, "") + "/";
  const navRef = useRef<HTMLElement>(null);
  const pendingFocus = useRef<string | null>(null);

  function navigateTo(href: string) {
    pendingFocus.current = href === path ? null : href;
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  useLayoutEffect(() => {
    // Only transfer focus for a committed navigation started by one of our links.
    const destination = pendingFocus.current;
    pendingFocus.current = null;
    if (destination !== path || document.querySelector("[data-naval-game]")) return;

    const main = document.querySelector("main");
    if (main) {
      main.tabIndex = -1;
      main.focus({ preventScroll: true });
    }
  }, [path]);

  useLayoutEffect(() => {
    const nav = navRef.current!;
    const root = document.documentElement;
    const supportsFocusVisible = window.CSS?.supports?.("selector(:focus-visible)");
    let frame = 0;
    let animationFrame = 0;
    let previous = 0;
    let peak = 0;

    function measure() {
      const gap = parseFloat(getComputedStyle(nav).marginTop);
      // Include room for the focus outline below the sticky bar.
      root.style.setProperty("--nav-offset", `${gap + nav.offsetHeight + 6}px`);
    }
    const observer = new ResizeObserver(measure);

    function update() {
      frame = 0;
      // Ignore rubber-band overscroll at both ends of the page.
      const y = Math.max(0, Math.min(window.scrollY, root.scrollHeight - window.innerHeight));
      if (y > previous) peak = y;
      if (y <= nav.offsetHeight || peak - y >= REVEAL_DISTANCE ||
          (supportsFocusVisible && nav.querySelector(":focus-visible"))) {
        nav.removeAttribute("data-collapsed");
      } else if (y > previous && !nav.hasAttribute("data-collapsed")) {
        nav.setAttribute("data-collapsed", "");
      }
      previous = y;
    }

    function schedule() {
      if (!frame) frame = requestAnimationFrame(update);
    }

    // Stay in normal flow through scroll restoration, and permanently without JS (N9).
    function start() {
      frame = requestAnimationFrame(() => {
        measure();
        observer.observe(nav, { box: "border-box" });
        update();
        nav.setAttribute("data-scroll-nav", "");
        animationFrame = requestAnimationFrame(() => nav.setAttribute("data-animate", ""));
        window.addEventListener("scroll", schedule, { passive: true });
        window.addEventListener("resize", schedule);
      });
    }
    if (document.readyState === "complete") start();
    else window.addEventListener("pageshow", start, { once: true });
    return () => {
      window.removeEventListener("pageshow", start);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      cancelAnimationFrame(frame);
      cancelAnimationFrame(animationFrame);
      observer.disconnect();
      root.style.removeProperty("--nav-offset");
      nav.removeAttribute("data-animate");
      nav.removeAttribute("data-scroll-nav");
      nav.removeAttribute("data-collapsed");
    };
  }, [path]);

  return (
    <nav ref={navRef} data-nav onFocus={event => event.currentTarget.removeAttribute("data-collapsed")}>
      <Link className="brand" href="/" onNavigate={() => navigateTo("/")}><Crest /><b>{site.nav.brand}</b></Link>
      <div className="routes">
        {site.nav.links.map(({ id, label, href }) => (
          <Link key={id} data-nav-link={id} href={href} onNavigate={() => navigateTo(href)} aria-current={path === href ? "page" : undefined}>
            {label}
          </Link>
        ))}
      </div>
    </nav>
  );
}
