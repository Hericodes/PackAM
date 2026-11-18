import type { Metadata } from "next";
import Link from "next/link";
import { StudentNavbar } from "../../components/student/StudentNavbar";
import { MemeCard } from "../../components/memes/MemeCard";
import { ShareButton } from "../../components/share/ShareButton";
import { listPublishedMemes } from "../../lib/memes/meme-store";

export const metadata: Metadata = {
  title: "Wahala Corner 😂",
  description: "Campus wahala, small laugh, then chop. Memes from PackAM.",
  openGraph: { title: "PackAM Wahala Corner 😂", description: "Campus wahala, small laugh, then chop. Tap a card to see the answer." },
};
export const dynamic = "force-dynamic";

/** Wahala Corner: meme cards from the PackAM team. Open to everyone, so shared links work without an account. */
export default async function WahalaCornerPage() {
  const memes = await listPublishedMemes();
  return (
    <main className="min-h-screen pb-16">
      <StudentNavbar />
      <div className="packam-container max-w-2xl pt-5 sm:pt-9">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="pk-eyebrow">Laugh small 😂</p>
            <h1 className="pk-page-title mt-1">Wahala Corner</h1>
            <p className="pk-muted mt-1.5 text-sm leading-6 sm:text-base">Campus wahala, small laugh, then chop. Tap a card to see the answer.</p>
          </div>
          <ShareButton path="/wahala" title="PackAM Wahala Corner 😂" text="Come and laugh small on PackAM Wahala Corner 😂" />
        </div>
        {memes.length ? (
          <ul className="mt-6 grid gap-4" aria-label="Memes">
            {memes.map((meme) => <li key={meme.id}><MemeCard meme={meme} /></li>)}
          </ul>
        ) : (
          <div className="pk-empty mt-6 px-4 py-10">
            <p className="text-5xl" aria-hidden="true">🤭</p>
            <h2 className="mt-3 text-lg font-black">No wahala yet</h2>
            <p className="pk-muted mt-1 text-sm">The jokes are loading. Come back soon, or <Link href="/food" className="font-bold underline">order food</Link> while you wait.</p>
          </div>
        )}
      </div>
    </main>
  );
}
