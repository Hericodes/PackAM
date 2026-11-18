/**
 * Wahala Corner: meme cards admins post for students. A card shows its teaser ("You dey find girlfriend?"); tapping it
 * shows the punchline ("Nothing for you 😂 but don't worry, order food make your body come down"), an optional photo
 * and an optional button to a PackAM page. Every card has its own link to share. Pure, so the rules are unit-tested.
 */

export const MEME_TEASER_MAX = 140;
export const MEME_PUNCHLINE_MAX = 400;

/** The buttons a card can have, always to a PackAM page. */
export const MEME_BUTTONS = [
  { id: "food", label: "Order food 🍲", href: "/food" },
  { id: "shop", label: "Shop now 🛒", href: "/search" },
  { id: "print", label: "Print something 🖨️", href: "/printing" },
] as const;
export type MemeButtonId = (typeof MEME_BUTTONS)[number]["id"];

export type MemeInput = { teaser: string; punchline: string; imageUrl: string | null; ctaLabel: string | null; ctaHref: string | null; published: boolean };

export function memeButtonFor(id: unknown) {
  return MEME_BUTTONS.find((button) => button.id === id) ?? null;
}

/** The admin form: { teaser, punchline, imageUrl?, button? ("food" | "shop" | "print" | none), published? }. */
export function parseMemeInput(raw: unknown): { ok: true; data: MemeInput } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, error: "Write the meme first." };
  const input = raw as Record<string, unknown>;
  const teaser = typeof input.teaser === "string" ? input.teaser.trim() : "";
  const punchline = typeof input.punchline === "string" ? input.punchline.trim() : "";
  if (teaser.length < 3 || teaser.length > MEME_TEASER_MAX) return { ok: false, error: `The teaser needs 3 to ${MEME_TEASER_MAX} characters.` };
  if (punchline.length < 3 || punchline.length > MEME_PUNCHLINE_MAX) return { ok: false, error: `The punchline needs 3 to ${MEME_PUNCHLINE_MAX} characters.` };
  const imageUrl = typeof input.imageUrl === "string" && input.imageUrl.trim() ? input.imageUrl.trim() : null;
  if (imageUrl && (!imageUrl.startsWith("https://") || imageUrl.length > 500)) return { ok: false, error: "Upload the photo again." };
  const button = input.button === undefined || input.button === null || input.button === "" ? null : memeButtonFor(input.button);
  if (input.button && !button) return { ok: false, error: "Choose a button from the list." };
  const published = input.published === undefined ? true : input.published === true;
  return { ok: true, data: { teaser, punchline, imageUrl, ctaLabel: button?.label ?? null, ctaHref: button?.href ?? null, published } };
}

/** The share message for a card: the teaser, then the link. */
export function memeShareText(teaser: string) {
  return `${teaser} 😂 Tap to see the answer on PackAM Wahala Corner`;
}
