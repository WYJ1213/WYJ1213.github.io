import NavalGameLauncher from "@/game/NavalGameLauncher";
import { site } from "@/content/site";
import { Chibi } from "@/components/Chibi";
import { PageHead } from "@/components/PageHead";

const page = site.harbourPage;
export const metadata = { title: page.title };

export default function Harbour() {
  return (
    <main id="harbour-page" className="pg">
      <PageHead page={page} />
      <NavalGameLauncher title={page.gameTitle} launchLabel={page.launch}>
        <p className="ck">{page.kicker}</p>
        <h2>{page.gameTitle}</h2>
        <p>{page.status}</p>
      </NavalGameLauncher>
      <div className="crewrow">
        <Chibi role="captain" base="helm" eager />
        <Chibi role="cardinal" eager />
        <p>{page.crew}</p>
      </div>
    </main>
  );
}
