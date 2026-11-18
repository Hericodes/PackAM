import type { Metadata } from "next";
import { requireAdminAccess } from "../../../lib/admin/admin-access";
import { MEME_MIGRATION, listAllMemes, memesReady } from "../../../lib/memes/meme-store";
import { MemeManager } from "../../../components/admin/MemeManager";

export const metadata: Metadata = { title: "Wahala Corner" };
export const dynamic = "force-dynamic";

/** Admin → Wahala Corner: post, hide and delete the meme cards students see at /wahala. */
export default async function AdminMemesPage() {
  await requireAdminAccess("/admin/memes");
  const ready = await memesReady();
  const memes = ready ? await listAllMemes() : [];
  return (
    <main className="min-h-screen">
      <div className="packam-container max-w-3xl py-8">
        <p className="text-xs font-black uppercase tracking-widest text-black/40">Students</p>
        <h1 className="mt-1 text-3xl font-black">Wahala Corner 😂</h1>
        <p className="mt-2 text-sm leading-6 text-black/60">Meme cards for students at <a href="/wahala" target="_blank" className="font-bold underline">/wahala</a>. They see the teaser, tap it, and get the punchline with an optional photo and button. Every card can be shared to WhatsApp and social media.</p>
        {ready ? <MemeManager initial={memes.map((meme) => ({ ...meme, createdAt: meme.createdAt.toISOString() }))} /> : (
          <p role="status" className="mt-5 rounded-2xl bg-[#fff3d6] p-4 text-sm font-semibold text-[#6b4700]">Wahala Corner isn’t set up on this database yet. It turns on once migration {MEME_MIGRATION} is applied.</p>
        )}
      </div>
    </main>
  );
}
