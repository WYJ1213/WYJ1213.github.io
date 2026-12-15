"use client";

import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { site } from "@/content/site";

const page = site.contactPage;

export function Mail() {
  const address = useRef<HTMLParagraphElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const [status, setStatus] = useState("");

  useEffect(() => {
    document.documentElement.dataset.copyReady = "true";
    return () => {
      delete document.documentElement.dataset.copyReady;
      clearTimeout(timer.current);
    };
  }, []);

  async function copy() {
    clearTimeout(timer.current);
    // Commit the empty live region even when the clipboard API fails synchronously.
    flushSync(() => setStatus(""));
    let message: string = page.success;
    try {
      await navigator.clipboard.writeText(page.email);
    } catch {
      if (!address.current) return;
      const selection = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(address.current);
      selection?.removeAllRanges();
      selection?.addRange(range);
      message = page.failure;
    }
    if (!address.current) return;
    setStatus(message);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setStatus(""), 2200);
  }

  return (
    <div className="mail">
      <p className="ck">{page.kicker}</p>
      <p className="addr" data-email-display ref={address}>{page.email}</p>
      <div className="mrow">
        <button type="button" data-copy-email className="big" onClick={copy}>{page.copy}</button>
        <a className="ghost" data-mailto href={"mailto:" + page.email}>{page.mail}</a>
      </div>
      <p data-copy-status className="cstat" aria-live="polite">{status}</p>
    </div>
  );
}
