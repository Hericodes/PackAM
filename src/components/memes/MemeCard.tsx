"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { ShareButton } from "../share/ShareButton";
import { memeShareText } from "../../lib/memes/meme-rules";
import { productImageDeliveryUrl } from "../../lib/cloudinary-url";

export type MemeCardView = { id: string; teaser: string; punchline: string; imageUrl: string | null; ctaLabel: string | null; ctaHref: string | null };

/** Warm, bright backgrounds, picked from the card's id so each card keeps its colour. */
const BACKGROUNDS = [
  "from-[#ff7a00] to-[#ff2e63]",
  "from-[#7b2ff7] to-[#f107a3]",
  "from-[#00b09b] to-[#4b6cb7]",
  "from-[#f7971e] to-[#ffd200]",
  "from-[#1f1300] to-[#875a00]",
  "from-[#11998e] to-[#38ef7d]",
];
const backgroundFor = (id: string) => BACKGROUNDS[[...id].reduce((sum, char) => sum + char.charCodeAt(0), 0) % BACKGROUNDS.length];

/** One meme: the teaser first; tap it to see the punchline, the photo, the button and Share. */
export function MemeCard({ meme, startRevealed = false }: { meme: MemeCardView; startRevealed?: boolean }) {
  const [revealed, setRevealed] = useState(startRevealed);
  return (
    <article className={`overflow-hidden rounded-[26px] bg-gradient-to-br ${backgroundFor(meme.id)} text-white shadow-[0_18px_40px_-24px_rgba(0,0,0,0.6)]`}>
      <button type="button" onClick={() => setRevealed(true)} aria-expanded={revealed} className="block w-full p-5 text-left focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-white sm:p-6">
        <p className="text-[clamp(1.25rem,5vw,1.6rem)] font-black leading-tight tracking-tight">{meme.teaser}</p>
        {!revealed && <p className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-white/20 px-3 py-1.5 text-sm font-black motion-safe:animate-pulse">Tap to see 👀</p>}
      </button>
      {revealed && (
        <div className="pk-anim-rise border-t border-white/20 bg-black/15 p-5 sm:p-6">
          <p className="text-4xl" aria-hidden="true">😂</p>
          <p className="mt-2 text-lg font-bold leading-snug">{meme.punchline}</p>
          {meme.imageUrl && (
            <div className="relative mt-4 aspect-square w-full overflow-hidden rounded-2xl bg-black/20 sm:aspect-[4/3]">
              <Image src={productImageDeliveryUrl(meme.imageUrl)} alt="" fill sizes="(min-width: 640px) 560px, 100vw" className="object-cover" />
            </div>
          )}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {meme.ctaLabel && meme.ctaHref && <Link href={meme.ctaHref} className="inline-flex min-h-10 items-center rounded-full bg-white px-4 text-sm font-black text-black transition hover:bg-white/90">{meme.ctaLabel}</Link>}
            <ShareButton path={`/wahala/${meme.id}`} title={meme.teaser} text={memeShareText(meme.teaser)} tone="dark" />
          </div>
        </div>
      )}
    </article>
  );
}
