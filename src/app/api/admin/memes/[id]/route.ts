import { adminApiAccess } from "../../../../../lib/admin/admin-access";
import { deleteMeme, updateMeme } from "../../../../../lib/memes/meme-store";

export const runtime = "nodejs";

type Context = { params: Promise<{ id: string }> };

/** Edit a meme, or just { published } to show or hide it. */
export async function PATCH(request: Request, context: Context) {
  const allowed = await adminApiAccess();
  if (!allowed.ok) return allowed.response;
  const { id } = await context.params;
  let body: unknown;
  try { body = await request.json(); } catch { return Response.json({ error: "Nothing to save." }, { status: 400 }); }
  try {
    const result = await updateMeme(allowed.access.userId, id, body);
    return Response.json(result.body, { status: result.status });
  } catch (error) {
    console.error("MEME UPDATE ERROR:", error instanceof Error ? error.name : "Unknown error");
    return Response.json({ error: "We couldn’t save that meme. Try again." }, { status: 500 });
  }
}

export async function DELETE(_request: Request, context: Context) {
  const allowed = await adminApiAccess();
  if (!allowed.ok) return allowed.response;
  const { id } = await context.params;
  try {
    const result = await deleteMeme(allowed.access.userId, id);
    return Response.json(result.body, { status: result.status });
  } catch (error) {
    console.error("MEME DELETE ERROR:", error instanceof Error ? error.name : "Unknown error");
    return Response.json({ error: "We couldn’t delete that meme. Try again." }, { status: 500 });
  }
}
