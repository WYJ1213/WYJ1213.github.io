import type { Metadata } from "next";
import { site } from "@/content/site";
import { Navigation } from "@/components/Navigation";
import { Carrier } from "@/components/Chibi";
import { Radar } from "@/components/Radar";
import { Viola } from "@/components/Viola";
import "./globals.css";

export const metadata: Metadata = {
  title: site.hero.name,
  description: site.description,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>
        <Radar />
        <div className="veil" aria-hidden="true" />
        <div className="wrapper">
          <Navigation />
          {children}
        </div>
        <Carrier />
        <Viola />
      </body>
    </html>
  );
}
