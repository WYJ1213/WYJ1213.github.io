import { site } from "@/content/site";
import { Chibi } from "@/components/Chibi";
import { PageHead } from "@/components/PageHead";

const page = site.harbourPage;
export const metadata = { title: page.title };

export default function Harbour() {
  return (
    <main id="harbour-page" className="pg">
      <PageHead page={page} />
      <div className="game" data-game-frame>
        <div aria-hidden="true" className="gscope"><i className="sw" /></div>
        <div className="gin">
          <p className="ck">{page.kicker}</p>
          <h2>{page.gameTitle}</h2>
          <p>{page.status}</p>
          <span className="big dim" aria-disabled="true">
            <b>{page.launch}</b> <small>{page.soon}</small>
          </span>
        </div>
        {["tl", "tr", "bl", "br"].map(corner => <i key={corner} className={"gc " + corner} aria-hidden="true" />)}
      </div>
      <div className="crewrow">
        <Chibi role="captain" base="helm" eager />
        <Chibi role="cardinal" eager />
        <p>{page.crew}</p>
      </div>
    </main>
  );
}
