import { auth } from "../../../../../auth";
import { consumeRateLimit } from "../../../../../lib/rate-limit";
import { CustomOrderError, requestNewQuote } from "../../../../../lib/custom-orders/custom-order-store";

type Context = { params: Promise<{ id: string }> };

/** The student's price expired: ask PackAM for a new one. */
export async function POST(_request: Request, context: Context) {
  const session = await auth();
  if (!session?.user) return Response.json({ error: "Sign in to continue." }, { status: 401 });
  if (session.user.role !== "STUDENT") return Response.json({ error: "Student access required." }, { status: 403 });
  const rate = await consumeRateLimit(`custom-order-requote:${session.user.id}`, 10, 60 * 60 * 1000);
  if (!rate.allowed) return Response.json({ error: "Please wait before asking again." }, { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } });
  const { id } = await context.params;
  try {
    return Response.json({ request: await requestNewQuote({ userId: session.user.id, requestId: id }) });
  } catch (error) {
    if (error instanceof CustomOrderError) return Response.json({ error: error.message }, { status: error.status });
    console.error("CUSTOM ORDER REQUOTE ERROR:", error instanceof Error ? error.name : "Unknown error");
    return Response.json({ error: "We couldn’t ask for a new price. Please try again." }, { status: 400 });
  }
}
