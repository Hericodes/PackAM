import { auth } from "../../../../../auth";
import { db } from "../../../../../lib/db";
import { writeAuditLog } from "../../../../../lib/audit";
import { CustomOrderError, quoteCustomOrder } from "../../../../../lib/custom-orders/custom-order-store";
import { parseQuoteDecisions, QUOTE_NOTE_MAX } from "../../../../../lib/custom-orders/custom-order-rules";

type Context = { params: Promise<{ id: string }> };
// QUOTED (a price for a custom order) is set through quoteCustomOrder below; a priced order can still be closed.
const transitions: Record<string, string[]> = { PENDING: ["CHECKING", "UNAVAILABLE"], CHECKING: ["AVAILABLE", "UNAVAILABLE"], QUOTED: ["UNAVAILABLE"] };

export async function PATCH(request: Request, context: Context) {
  const session = await auth();
  if (!session?.user || session.user.role !== "ADMIN") return Response.json({ error: "Admin access required." }, { status: 403 });
  const { id } = await context.params;
  let body: unknown;
  try { body = await request.json(); } catch { return Response.json({ error: "Invalid request." }, { status: 400 }); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return Response.json({ error: "Invalid request." }, { status: 400 });
  const input = body as { status?: unknown; productId?: unknown; items?: unknown; note?: unknown };
  // Custom order: answer every item (found at a price per unit, or not found); the student is notified and can pay
  // for the found items for 24 hours. Body: { status: "QUOTED", items: [{ itemId, found, unitPrice? }], note? }.
  if (input.status === "QUOTED") {
    const order = await db.productRequest.findUnique({ where: { id }, select: { items: { orderBy: { position: "asc" }, select: { id: true } } } });
    if (!order) return Response.json({ error: "Custom order not found." }, { status: 404 });
    const decisions = parseQuoteDecisions(input.items, order.items.map((item) => item.id));
    if (!decisions.ok) return Response.json({ error: decisions.error }, { status: 400 });
    if (input.note !== undefined && input.note !== null && (typeof input.note !== "string" || input.note.length > QUOTE_NOTE_MAX)) {
      return Response.json({ error: `Keep the note to the student under ${QUOTE_NOTE_MAX} characters.` }, { status: 400 });
    }
    try {
      return Response.json({ request: await quoteCustomOrder({ adminId: session.user.id, requestId: id, decisions: decisions.decisions, note: typeof input.note === "string" ? input.note : null }) });
    } catch (error) {
      if (error instanceof CustomOrderError) return Response.json({ error: error.message }, { status: error.status });
      console.error("ADMIN CUSTOM ORDER QUOTE ERROR:", error instanceof Error ? error.name : "Unknown error");
      return Response.json({ error: "Unable to set the price." }, { status: 400 });
    }
  }
  if (typeof input.status !== "string" || !["CHECKING", "AVAILABLE", "UNAVAILABLE"].includes(input.status) || (input.productId !== undefined && input.productId !== null && typeof input.productId !== "string")) return Response.json({ error: "Choose a valid request status." }, { status: 400 });
  try {
    const result = await db.$transaction(async (tx) => {
      const item = await tx.productRequest.findUnique({ where: { id }, select: { id: true, userId: true, status: true, requestedName: true, productId: true } });
      if (!item) throw new Error("REQUEST_NOT_FOUND");
      if (!transitions[item.status]?.includes(input.status as string) && !(item.status === input.status && (input.status !== "AVAILABLE" || !!(input.productId || item.productId)))) throw new Error("INVALID_REQUEST_TRANSITION");
      const productId = input.status === "AVAILABLE" ? (typeof input.productId === "string" ? input.productId : item.productId) : null;
      if (input.status === "AVAILABLE" && !productId) throw new Error("SELECT_PRODUCT");
      if (productId) {
        const product = await tx.product.findFirst({ where: { id: productId, status: "ACTIVE" }, select: { id: true } });
        if (!product) throw new Error("PRODUCT_NOT_FOUND");
      }
      const changed = await tx.productRequest.updateMany({ where: { id, status: item.status }, data: { status: input.status as "CHECKING" | "AVAILABLE" | "UNAVAILABLE", productId } });
      if (changed.count !== 1) throw new Error("REQUEST_CHANGED");
      // Closed as "couldn't find": every item shows it, and no price is left payable.
      if (input.status === "UNAVAILABLE") await tx.productRequestItem.updateMany({ where: { requestId: id }, data: { status: "NOT_FOUND", unitPrice: null, productId: null } });
      if (item.status !== input.status) {
        const message = input.status === "CHECKING" ? "We’re checking shops around campus for your custom order 👀" : input.status === "AVAILABLE" ? "Good news: what you asked for is now in the PackAM marketplace." : "We searched, but couldn’t get your custom order this time. Try again another day?";
        await tx.notification.createMany({ data: [{ userId: item.userId, type: "PRODUCT_REQUEST", title: input.status === "AVAILABLE" ? "Found it" : input.status === "UNAVAILABLE" ? "Custom order update" : "We’re on it", message, relatedType: "PRODUCT_REQUEST", relatedId: id, idempotencyKey: `product-request-status:${id}:${input.status}` }], skipDuplicates: true });
        await writeAuditLog(tx, { actorId: session.user.id, action: "PRODUCT_REQUEST_STATUS_CHANGED", resource: "ProductRequest", resourceId: id, previousState: { status: item.status, productId: item.productId }, newState: { status: input.status as string, productId } });
      }
      return tx.productRequest.findUnique({ where: { id }, select: { id: true, requestedName: true, status: true, productId: true, product: { select: { id: true, name: true } } } });
    });
    return Response.json({ request: result });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    const status = message === "REQUEST_NOT_FOUND" || message === "PRODUCT_NOT_FOUND" ? 404 : message === "SELECT_PRODUCT" || message === "INVALID_REQUEST_TRANSITION" ? 409 : 400;
    console.error("ADMIN PRODUCT REQUEST UPDATE ERROR:", message || "Unknown error");
    return Response.json({ error: status === 404 ? "Request or active product not found." : status === 409 ? message === "SELECT_PRODUCT" ? "Select a catalogue product before marking this request found." : "This request cannot move to that status." : "Unable to update the request." }, { status });
  }
}
