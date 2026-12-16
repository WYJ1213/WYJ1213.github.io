"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLayoutEffect, useRef } from "react";
import { site } from "@/content/site";
import { Crest } from "./Artwork";

const REVEAL_DISTANCE = 24;
const RESTORE_WINDOW_MS = 1500;

function supportsFocusVisible() {
  return window.CSS?.supports?.("selector(:focus-visible)");
}

export function Navigation() {
  const path = usePathname().replace(/\/$/, "") + "/";
  const navRef = useRef<HTMLElement>(null);
  const pendingFocus = useRef<string | null>(null);
  const restoreUntil = useRef<number | null>(null);

  function navigateTo(href: string) {
    pendingFocus.current = href === path ? null : href;
    // These links own the scroll reset. Avoid a second scrollIntoView by Next.
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  useLayoutEffect(() => {
    // Only transfer focus for a committed navigation started by one of our links.
    const destination = pendingFocus.current;
    pendingFocus.current = null;
    if (destination !== path) return;
    // The old page may have scrolled while the destination was loading.
    window.scrollTo({ top: 0, behavior: "instant" });
    if (document.querySelector("[data-naval-game]")) return;

    const main = document.querySelector("main");
    if (main) {
      main.tabIndex = -1;
      main.focus({ preventScroll: true });
    }
  }, [path]);

  useLayoutEffect(() => {
    const nav = navRef.current!;
    const root = document.documentElement;
    const canMatchFocus = supportsFocusVisible();
    let restoreTimer = 0;
    let canRestore = true;
    let frame = 0;
    let previous = 0;
    let peak = 0;
    let hasInput = false;
    let restoring = false;
    const inputs = ["wheel", "touchstart", "pointerdown", "keydown"];

    function recordInput() {
      hasInput = true;
      restoring = false;
    }

    function scrollPosition() {
      // Ignore rubber-band overscroll at both ends of the page.
      return Math.max(0, Math.min(window.scrollY, root.scrollHeight - window.innerHeight));
    }

    function limitRestoration() {
      // Keep the same deadline across client-side route changes.
      restoreUntil.current ??= Date.now() + RESTORE_WINDOW_MS;
      const remaining = restoreUntil.current - Date.now();
      window.clearTimeout(restoreTimer);
      canRestore = remaining > 0;
      if (canRestore) {
        restoreTimer = window.setTimeout(() => {
          canRestore = false;
          if (restoring) {
            restoring = false;
            previous = peak = scrollPosition();
          }
        }, remaining);
      }
    }

    function resetBaseline(event: Event) {
      cancelAnimationFrame(frame);
      if (event instanceof PageTransitionEvent && event.persisted) {
        restoreUntil.current = null;
        hasInput = false;
        restoring = true;
      }
      limitRestoration();
      update();
      if (!hasInput) peak = previous;
    }

    function measure() {
      const gap = parseFloat(getComputedStyle(nav).marginTop);
      // Include room for the focus outline below the sticky bar.
      root.style.setProperty("--nav-offset", `${gap + nav.offsetHeight + 6}px`);
    }
    const observer = new ResizeObserver(measure);

    function update() {
      frame = 0;
      const y = scrollPosition();
      const height = nav.offsetHeight;
      const pinned = nav.hasAttribute("data-pinned");
      const focused = canMatchFocus && nav.querySelector(":focus-visible");
      // Restoration can jump in either direction, including after pageshow.
      // Small corrections following a jump must not accumulate into a reveal.
      if (canRestore && !hasInput && Math.abs(y - previous) > height) restoring = true;
      if (restoring || y > previous) peak = y;

      // Keep the bar in flow until its last pixel (including the top gap) is gone.
      const pin = !pinned && y > 0 && (focused || nav.getBoundingClientRect().bottom <= 0);
      if (pin || restoring) nav.removeAttribute("data-animate");
      else if (pinned) nav.setAttribute("data-animate", "");
      if (pin) nav.setAttribute("data-pinned", "");
      else if (y === 0) nav.removeAttribute("data-pinned");

      if (pin && !focused) {
        nav.setAttribute("data-collapsed", "");
      } else if (focused || y <= height || peak - y >= REVEAL_DISTANCE) {
        nav.removeAttribute("data-collapsed");
      } else if (pinned && (restoring || y > previous)) {
        nav.setAttribute("data-collapsed", "");
      }
      if (y === 0) restoring = false;
      previous = y;
    }

    function schedule() {
      if (!frame) frame = requestAnimationFrame(update);
    }

    measure();
    observer.observe(nav, { box: "border-box" });
    if (document.readyState === "complete") limitRestoration();
    update();
    nav.setAttribute("data-scroll-nav", "");
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    for (const type of inputs) {
      window.addEventListener(type, recordInput, { passive: true, capture: true });
    }
    window.addEventListener("load", resetBaseline);
    window.addEventListener("pageshow", resetBaseline);
    return () => {
      for (const type of inputs) window.removeEventListener(type, recordInput, true);
      window.removeEventListener("load", resetBaseline);
      window.removeEventListener("pageshow", resetBaseline);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      window.clearTimeout(restoreTimer);
      cancelAnimationFrame(frame);
      observer.disconnect();
      root.style.removeProperty("--nav-offset");
      nav.removeAttribute("data-animate");
      nav.removeAttribute("data-pinned");
      nav.removeAttribute("data-scroll-nav");
      nav.removeAttribute("data-collapsed");
    };
  }, [path]);

  return (
    <nav ref={navRef} data-nav onFocus={event => {
      const nav = event.currentTarget;
      if (window.scrollY > 0 && supportsFocusVisible() && event.target.matches(":focus-visible")) {
        if (!nav.hasAttribute("data-pinned")) nav.removeAttribute("data-animate");
        nav.setAttribute("data-pinned", "");
      }
      nav.removeAttribute("data-collapsed");
    }}>
      <Link className="brand" href="/" scroll={false} onNavigate={() => navigateTo("/")}><Crest /><b>{site.nav.brand}</b></Link>
      <div className="routes">
        {site.nav.links.map(({ id, label, href }) => (
          <Link key={id} data-nav-link={id} href={href} scroll={false} onNavigate={() => navigateTo(href)} aria-current={path === href ? "page" : undefined}>
            {label}
          </Link>
        ))}
      </div>
    </nav>
  );
}
