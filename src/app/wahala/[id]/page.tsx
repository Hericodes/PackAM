import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { StudentNavbar } from "../../../components/student/StudentNavbar";
import { MemeCard } from "../../../components/memes/MemeCard";
import { getPublishedMeme } from "../../../lib/memes/meme-store";
import { productImageDeliveryUrl } from "../../../lib/cloudinary-url";

type Props = { params: Promise<{ id: string }> };
export const dynamic = "force-dynamic";

/** The link people share: WhatsApp and social apps show the teaser (and photo) as the preview. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const meme = await getPublishedMeme((await params).id);
  if (!meme) return { title: "Wahala Corner 😂" };
  const description = "Tap to see the answer 😂 · PackAM Wahala Corner";
  return {
    title: meme.teaser,
    description,
    openGraph: { title: meme.teaser, description, ...(meme.imageUrl ? { images: [{ url: productImageDeliveryUrl(meme.imageUrl) }] } : {}) },
    twitter: { card: meme.imageUrl ? "summary_large_image" : "summary", title: meme.teaser, description },
  };
}

/** One shared meme, then the rest of Wahala Corner. */
export default async function MemePage({ params }: Props) {
  const meme = await getPublishedMeme((await params).id);
  if (!meme) notFound();
  return (
    <main className="min-h-screen pb-16">
      <StudentNavbar />
      <div className="packam-container max-w-2xl pt-5 sm:pt-9">
        <p className="pk-eyebrow">PackAM Wahala Corner 😂</p>
        <div className="mt-4"><MemeCard meme={meme} /></div>
        <div className="mt-6 flex flex-wrap gap-2">
          <Link href="/wahala" className="pk-btn pk-btn-primary">More wahala 😂</Link>
          <Link href="/food" className="pk-btn pk-btn-secondary">Order food 🍲</Link>
        </div>
      </div>
    </main>
  );
}
