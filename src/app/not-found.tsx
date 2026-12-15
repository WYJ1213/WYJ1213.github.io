import Link from "next/link";
import { site } from "@/content/site";
import { Chibi } from "@/components/Chibi";

export default function NotFound() {
  return (
    <main id="not-found-page" className="flex flex-col items-center justify-center gap-8 text-center">
      <h1>{site.notFound.heading}</h1>
      <Link data-home href="/" className="ghost">{site.notFound.home}</Link>
      <Chibi role="captain" base="binoculars" eager />
    </main>
  );
}
