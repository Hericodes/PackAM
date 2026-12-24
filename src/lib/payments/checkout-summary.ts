/**
 * What the Avenz checkout shows for a PackAM payment: a short title plus a few detail lines, never the whole item list
 * (a long list made the title huge and pushed the Pay button off the screen). Pure, so it is unit-tested directly.
 */
import { shortenText, type AvenzDetail } from "./providers/avenz-core";

export type CheckoutSummary = { title: string; details: AvenzDetail[] };

type SnapshotLike = { items?: unknown; deliveryLocationLabel?: unknown } | null | undefined;

function snapshotItems(snapshot: SnapshotLike) {
  if (!snapshot || !Array.isArray(snapshot.items)) return [];
  return snapshot.items.flatMap((item) => {
    const { productName, quantity } = (item ?? {}) as { productName?: unknown; quantity?: unknown };
    if (typeof productName !== "string" || !productName.trim()) return [];
    return [{ name: productName.trim(), quantity: Number.isSafeInteger(quantity) && (quantity as number) > 0 ? (quantity as number) : 1 }];
  });
}

/** "Biro (Blue) × 3", or "60-Leaf Exercise Book (Single) × 1 + 6 more", within `max` characters (the name gives way). */
function itemLine(items: { name: string; quantity: number }[], max: number) {
  const [first, ...rest] = items;
  const tail = ` × ${first.quantity}${rest.length ? ` + ${rest.length} more` : ""}`;
  return `${shortenText(first.name, Math.max(12, max - [...tail].length))}${tail}`;
}

/** A marketplace order: one kind of item is named outright; several become "11 items" with the first one as a detail. */
export function orderCheckoutSummary(snapshot: SnapshotLike, extra: AvenzDetail[] = []): CheckoutSummary {
  const items = snapshotItems(snapshot);
  const delivery = typeof snapshot?.deliveryLocationLabel === "string" ? snapshot.deliveryLocationLabel.trim() : "";
  const details: AvenzDetail[] = [];
  let title = "PackAM campus order";
  if (items.length === 1) {
    title = itemLine(items, 80);
  } else if (items.length > 1) {
    const count = items.reduce((sum, item) => sum + item.quantity, 0);
    title = `${count} items`;
    details.push({ label: "Items", value: itemLine(items, 60) });
  }
  if (delivery) details.push({ label: "Delivery", value: delivery });
  return { title, details: [...details, ...extra].slice(0, 4) };
}

/** A print job: the document's name, with its pages and copies underneath. */
export function printCheckoutSummary(job: { documentName: string; selectedPageCount: number; copies: number }): CheckoutSummary {
  return {
    title: shortenText(job.documentName, 80) || "PackAM printing",
    details: [
      { label: "Printing", value: `${job.selectedPageCount} ${job.selectedPageCount === 1 ? "page" : "pages"}` },
      { label: "Copies", value: String(job.copies) },
    ],
  };
}
