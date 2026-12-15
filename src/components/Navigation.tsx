"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { site } from "@/content/site";
import { Crest } from "./Artwork";

export function Navigation() {
  const path = usePathname().replace(/\/$/, "") + "/";
  return (
    <nav data-nav>
      <Link className="brand" href="/"><Crest /><b>{site.nav.brand}</b></Link>
      <div className="routes">
        {site.nav.links.map(({ id, label, href }) => (
          <Link key={id} data-nav-link={id} href={href} aria-current={path === href ? "page" : undefined}>
            {label}
          </Link>
        ))}
      </div>
    </nav>
  );
}
