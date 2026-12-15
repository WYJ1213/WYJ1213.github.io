import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { Chibi } from "@/components/Chibi";
import { Crest, Divider } from "@/components/Artwork";
import { site, type Project } from "@/content/site";

const { hero, quote, projects, moreProjects, experience, education, skills, offDuty, harbourPage, footer } = site;
const external = { target: "_blank", rel: "noopener noreferrer" };

function Hero() {
  return (
    <section id="hero" className="hero">
      <div>
        <figure data-quote className="quote">
          <blockquote>{quote.text}</blockquote>
          <figcaption>{quote.attribution}</figcaption>
        </figure>
        <h1>{hero.name}</h1>
        <div className="deg">{hero.degree}</div>
        <p>{hero.intro}</p>
        <p>{hero.search}</p>
        <div className="btns">
          {hero.ctas.map(({ id, href, label }) => /^https?:\/\//.test(href)
            ? <a key={id} data-cta={id} href={href} {...external}>{label}</a>
            : <Link key={id} data-cta={id} href={href}>{label}</Link>
          )}
        </div>
      </div>
      <div data-porthole className="port">
        <div aria-hidden="true" className="ticks" />
        <div aria-hidden="true" className="arc" />
        <div aria-hidden="true" className="rim" />
        <Image src={hero.photo} alt={hero.name} width={800} height={800} loading="eager" />
        <div aria-hidden="true" className="glass" />
        {Array.from({ length: 8 }, (_, i) => (
          <i aria-hidden="true" className="rv" key={i} style={{ rotate: (22.5 + 45 * i) + "deg" }} />
        ))}
        <Chibi role="captain" eager />
      </div>
    </section>
  );
}

type SectionProps = {
  name: keyof typeof site.subtitles;
  number: number;
  crew?: "intel" | "radar";
  children: ReactNode;
};

function Section({ name, number, crew, children }: SectionProps) {
  const id = name.replace(/[A-Z]/g, letter => "-" + letter.toLowerCase());
  return (
    <section id={id} className="sec">
      <header className="sh" data-section-head>
        <span className="badge" aria-hidden="true" data-badge>
          <b>{String(number).padStart(2, "0")}</b>
        </span>
        <div>
          <h2>{site[name].heading}</h2>
          <p className="sub" data-subtitle>{site.subtitles[name]}</p>
        </div>
        {crew && <Chibi role={crew} />}
      </header>
      {children}
    </section>
  );
}

function Bullets({ items }: { items: readonly string[] }) {
  return <ul data-bullets>{items.map(item => <li key={item}>{item}</li>)}</ul>;
}

function ProjectCard({ project }: { project: Project }) {
  const { slug, title, details, tags, summary, code, bullets } = project;
  return (
    <article data-project={slug} className={summary ? "hud" : "mini"}>
      <i aria-hidden="true" className="sweep" />
      <h3>{title}</h3>
      <p className="det">
        {details}
        {code && <a className="code" href={code.href} {...external}>{code.label}</a>}
      </p>
      {tags && <ul className="tags">{tags.map(tag => <li data-tag key={tag}>{tag}</li>)}</ul>}
      {summary && <p className="summ">{summary}</p>}
      <Bullets items={bullets} />
    </article>
  );
}

function Timeline({ children }: { children: ReactNode }) {
  return (
    <div className="timeline-panel">
      <ol data-timeline role="list" className="tl">{children}</ol>
    </div>
  );
}

function TimelineHeading({ title, line }: { title: string; line: { detail: string; date: string } }) {
  return (
    <>
      <span className="timeline-date">
        <svg data-tl-anchor aria-hidden="true" width="18" height="18" viewBox="0 0 20 20">
          <circle cx="10" cy="10" r="10" fill="#0B1726" />
          <g stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" fill="none">
            <circle cx="10" cy="4.5" r="1.8" />
            <path d="M10 6.3V17M6.5 8.5h7M3.5 11Q4.3 15 10 17Q15.7 15 16.5 11" />
            <path d="M3 13.6l.5-2.6 2.4 1.2m8.2 0 2.4-1.2.5 2.6" />
          </g>
        </svg>
        <span className="pill" data-pill>{line.date}</span>
      </span>
      <h3>{title}</h3>
      <p className="org">{line.detail}</p>
    </>
  );
}

function OffDuty() {
  return (
    <Section name="offDuty" number={6}>
      <div className="off">
        <div className="crew">
          {offDuty.crew.map(([role, caption]) => (
            <figure key={role}>
              <Chibi role={role} />
              <figcaption>{caption}</figcaption>
            </figure>
          ))}
        </div>
        <Link data-console className="console" href="/harbour/">
          <div className="scope" aria-hidden="true">
            <i className="sw" /><i className="blip b1" /><i className="blip b2" /><i className="blip b3" />
          </div>
          <div className="cbody">
            <p className="ck">{harbourPage.kicker}</p>
            <h3>{harbourPage.gameTitle}</h3>
            <p className="cd">{offDuty.description}</p>
            <span className="launch">
              {harbourPage.launch}
              <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12">
                <path d="M2 0L12 6 2 12Z" fill="currentColor" />
              </svg>
            </span>
          </div>
          <div className="lights" aria-hidden="true"><i /><i /><i /></div>
        </Link>
      </div>
    </Section>
  );
}

function Footer() {
  const { email, address, linkedin, github } = footer.links;
  return (
    <footer id="contact" className="foot">
      <div className="fl">
        <Crest footer />
        <div>
          <p>
            {email.label}: <Link href={email.href}>{address}</Link>
            {" · "}<a href={linkedin.href} {...external}>{linkedin.label}</a>
            {" · "}<a href={github.href} {...external}>{github.label}</a>
          </p>
          <p className="cr">{footer.copyright}</p>
        </div>
      </div>
      <Chibi role="whale" />
    </footer>
  );
}

export default function Home() {
  return (
    <>
      <main id="home-page">
        <Hero />
        <Divider />
        <Section name="projects" number={1} crew="radar">
          {projects.items.map(project => <ProjectCard key={project.slug} project={project} />)}
        </Section>
        <Section name="moreProjects" number={2}>
          <div className="grid2">
            {moreProjects.items.map(project => <ProjectCard key={project.slug} project={project} />)}
          </div>
        </Section>
        <Divider />
        <div className="two">
          <Section name="experience" number={3} crew="intel">
            <Timeline>
              <li>
                <TimelineHeading title={experience.role} line={experience.org} />
                <Bullets items={experience.bullets} />
              </li>
            </Timeline>
          </Section>
          <Section name="education" number={4}>
            <Timeline>
              {education.items.map(item => (
                <li key={item.degree.detail}>
                  <TimelineHeading title={item.school} line={item.degree} />
                  <p className="cw">{item.coursework}</p>
                  {"honour" in item && <p className="hon">{item.honour}</p>}
                </li>
              ))}
            </Timeline>
          </Section>
        </div>
        <Section name="skills" number={5}>
          <div className="skills">
            {skills.items.map(({ label, list }) => (
              <div key={label}><p><strong>{label}:</strong> {list}</p></div>
            ))}
          </div>
        </Section>
        <Divider />
        <OffDuty />
      </main>
      <Footer />
    </>
  );
}
