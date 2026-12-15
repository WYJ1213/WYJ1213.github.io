import Link from "next/link";
import { site } from "@/content/site";
import { Chibi } from "@/components/Chibi";
import { PageHead } from "@/components/PageHead";
import { Mail } from "./Mail";
import { Lighthouse } from "./Lighthouse";

const { contactPage: page } = site;
export const metadata = { title: page.title };

function Card({ id, label }: { id: "linkedin" | "github" | "resume"; label: string }) {
  return (
    <>
      <svg aria-hidden="true" viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.6">
        {id === "linkedin" && <path d="M3 21v-2a6 6 0 0 1 12 0v2zM13 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M16 5a4 4 0 0 1 0 7m1 2q5 1 5 7h-4" />}
        {id === "github" && <path d="m8 6-6 6 6 6m8-12 6 6-6 6M14 3l-4 18" />}
        {id === "resume" && <path d="M6 2h9l5 5v15H6zM15 2v5h5M9 12h8M9 16h8" />}
      </svg>
      <div><b>{label}</b><span>{page[id]}</span></div>
      <svg aria-hidden="true" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor">
        <path d="M1 8h14m-6-6 6 6-6 6" transform={id === "resume" ? undefined : "rotate(-45 8 8)"} />
      </svg>
    </>
  );
}

export default function Contact() {
  const { resume, linkedin, github } = page.links;
  return (
    <main id="contact-page" className="pg">
      <PageHead page={page} />
      <div className="cgrid"><Mail /><Lighthouse /></div>
      <div className="links">
        {[linkedin, github].map(link => (
          <a key={link.id} className="lk" data-link={link.id} href={link.href} target="_blank" rel="noopener">
            <Card {...link} />
          </a>
        ))}
        <Link className="lk" data-link={resume.id} href={resume.href}>
          <Card id={resume.id} label={site.resumePage.heading} />
        </Link>
      </div>
      <div className="crewrow"><Chibi role="signals" eager /><p>{page.crew}</p></div>
    </main>
  );
}
