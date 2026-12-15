import Image from "next/image";
import { site } from "@/content/site";
import { Chibi } from "@/components/Chibi";
import { PageHead } from "@/components/PageHead";

const { resumePage: page, hero, education, skills } = site;
export const metadata = { title: page.title };

export default function Resume() {
  const facts = [
    [education.heading, hero.degree],
    [page.looking, hero.search],
    [page.tools, skills.items[0].list],
  ];
  return (
    <main id="resume-page" className="pg">
      <PageHead page={page} />
      <div className="rgrid">
        <a className="sheet-wrap" href={page.pdf}>
          <Image data-resume-preview src={page.preview} alt={page.previewAlt}
            width={1082} height={1400} loading="eager" />
        </a>
        <div className="rside">
          <a className="big" data-download href={page.pdf} download>
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M9 1v11m-5-5 5 5 5-5M1 15v2h16v-2" />
            </svg>
            {page.download}
          </a>
          <a className="ghost" data-open-pdf href={page.pdf} target="_blank" rel="noopener">{page.open}</a>
          <div className="facts">
            {facts.map(([title, fact]) => <div key={title}><h2>{title}</h2><p>{fact}</p></div>)}
          </div>
          <Chibi role="engineer" eager />
        </div>
      </div>
    </main>
  );
}
