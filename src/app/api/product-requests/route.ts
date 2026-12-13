import { auth } from "../../../auth";
import { db } from "../../../lib/db";
import { consumeRateLimit } from "../../../lib/rate-limit";
import { CUSTOM_ORDER_SELECT, createCustomOrder } from "../../../lib/custom-orders/custom-order-store";
import { ORDER_NOTE_MAX, parseCustomOrderItems } from "../../../lib/custom-orders/custom-order-rules";

export async function GET() {
  const session = await auth();
  if (!session?.user) return Response.json({ error: "Sign in to see your custom orders." }, { status: 401 });
  if (session.user.role !== "STUDENT") return Response.json({ error: "Student access required." }, { status: 403 });
  const requests = await db.productRequest.findMany({ where: { userId: session.user.id }, orderBy: { createdAt: "desc" }, take: 50, select: CUSTOM_ORDER_SELECT });
  return Response.json({ requests });
}

/**
 * A new custom order: { items: [{ name, details?, quantity }], note? }. An older client's single item
 * ({ productName, quantity, variant, note }) is read as a one-item list.
 */
export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user) return Response.json({ error: "Sign in to send a custom order." }, { status: 401 });
  if (session.user.role !== "STUDENT") return Response.json({ error: "Student access required." }, { status: 403 });
  const rate = await consumeRateLimit(`product-request:${session.user.id}`, 8, 60 * 60 * 1000);
  if (!rate.allowed) return Response.json({ error: "Please wait a little before sending another custom order." }, { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } });
  let body: unknown;
  try { body = await request.json(); } catch { return Response.json({ error: "Add at least one item." }, { status: 400 }); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return Response.json({ error: "Add at least one item." }, { status: 400 });
  const input = body as { items?: unknown; note?: unknown; productName?: unknown; quantity?: unknown; variant?: unknown };
  const rawItems = input.items !== undefined ? input.items : [{ name: input.productName, details: input.variant, quantity: input.quantity }];
  const items = parseCustomOrderItems(rawItems);
  if (!items.ok) return Response.json({ error: items.error }, { status: 400 });
  const note = typeof input.note === "string" ? input.note.trim() : "";
  if (input.note !== undefined && input.note !== null && typeof input.note !== "string") return Response.json({ error: "Check your note." }, { status: 400 });
  if (note.length > ORDER_NOTE_MAX) return Response.json({ error: `Keep the note under ${ORDER_NOTE_MAX} characters.` }, { status: 400 });
  const created = await createCustomOrder({ userId: session.user.id, items: items.items, note: note || null });
  return Response.json({ request: created }, { status: 201 });
}
