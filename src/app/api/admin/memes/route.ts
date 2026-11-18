import { adminApiAccess } from "../../../../lib/admin/admin-access";
import { createMeme } from "../../../../lib/memes/meme-store";

export const runtime = "nodejs";

/** Post a meme on Wahala Corner. Body { teaser, punchline, imageUrl?, button?, published? }. */
export async function POST(request: Request) {
  const allowed = await adminApiAccess();
  if (!allowed.ok) return allowed.response;
  let body: unknown;
  try { body = await request.json(); } catch { return Response.json({ error: "Write the meme first." }, { status: 400 }); }
  try {
    const result = await createMeme(allowed.access.userId, body);
    return Response.json(result.body, { status: result.status });
  } catch (error) {
    console.error("MEME CREATE ERROR:", error instanceof Error ? error.name : "Unknown error");
    return Response.json({ error: "We couldn’t post that meme. Try again." }, { status: 500 });
  }
}
