import { FilePlus2 } from "lucide-react";
import { titleOf, usePage, useTopic, workspace } from "../store/app";
import type { PageId } from "../store/types";
import { newPage } from "./pageMenu";
import { PageIcon } from "./PageIcon";
import { followLink } from "./PageRow";
import { ago } from "./time";
import { Cover } from "../page/Cover";

function Card({ id }: { id: PageId }) {
  const title = usePage(id, (page) => page.title);
  const visitedAt = usePage(id, (page) => page.visitedAt);
  const cover = usePage(id, (page) => page.cover);
  return (
    <a className="card" href="/" onClick={(event) => followLink(event, id)}>
      <span className="card-cover">{cover && <Cover cover={cover} />}</span>
      <span className="card-icon">
        <PageIcon id={id} size={26} />
      </span>
      <b>{titleOf(title)}</b>
      <small>{visitedAt ? ago(visitedAt) : ""}</small>
    </a>
  );
}

const greeting = (hour = new Date().getHours()) =>
  hour < 5
    ? "Good night"
    : hour < 12
      ? "Good morning"
      : hour < 18
        ? "Good afternoon"
        : "Good evening";

export function Home() {
  const recents = useTopic("recents", () => workspace.recents());
  return (
    <main className="home">
      <h1>{greeting()}</h1>
      {recents.length > 0 && <h2>Recently visited</h2>}
      <div className="cards">
        {recents.map((id) => (
          <Card key={id} id={id} />
        ))}
        <button type="button" className="card card-new" onClick={() => newPage()}>
          <FilePlus2 aria-hidden="true" size={26} />
          New page
        </button>
      </div>
    </main>
  );
}
