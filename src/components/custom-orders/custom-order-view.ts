import { quoteState, type QuoteState } from "../../lib/custom-orders/custom-order-rules";

/** A custom order as GET /api/product-requests returns it (dates as ISO strings). */
export type CustomOrderView = {
  id: string;
  requestedName: string;
  status: string;
  createdAt: string;
  description: string | null;
  quoteNote: string | null;
  quoteExpiresAt: string | null;
  orderId: string | null;
  product: { id: string; name: string; status?: string } | null;
  items: Array<{ id: string; name: string; details: string | null; quantity: number; status: string; unitPrice: number | null }>;
};

export function quoteOfView(order: CustomOrderView, now: Date = new Date()): QuoteState {
  return quoteState({ status: order.status, quoteExpiresAt: order.quoteExpiresAt ? new Date(order.quoteExpiresAt) : null, items: order.items }, now);
}

/** Orders still moving (sent, being found, priced) come before finished ones. */
export const isActiveCustomOrder = (status: string) => status === "PENDING" || status === "CHECKING" || status === "QUOTED";
