/**
 * Which payment provider new checkouts use. Pure, so it is unit-tested.
 *
 * - PAYMENT_PROVIDER=PAYSTACK, AVENZ or MANUAL switches *new* checkouts to Paystack, the Avenz payment hub or manual bank
 *   transfer; anything else (or unset) keeps OPay,
 *   so deploying this code never moves live traffic by itself.
 * - An existing payment attempt always continues with the provider it was created with: its checkout
 *   link, status checks, webhooks and review all use that provider.
 */
export const SUPPORTED_PROVIDERS = ["OPAY", "PAYSTACK", "AVENZ", "MANUAL"] as const;
export type SupportedProvider = (typeof SUPPORTED_PROVIDERS)[number];

export function activeCheckoutProvider(env: Record<string, string | undefined>): SupportedProvider {
  const chosen = env.PAYMENT_PROVIDER?.trim().toUpperCase();
  if (chosen === "PAYSTACK") return "PAYSTACK";
  // AVENZ: Avenz Lab's payment hub, which runs the OPay checkout for every Avenz Lab product.
  if (chosen === "AVENZ") return "AVENZ";
  // MANUAL: students pay PackAM's bank account and an admin confirms the credit by hand (marketplace and food).
  if (chosen === "MANUAL") return "MANUAL";
  return "OPAY";
}

/**
 * Printing has no manual-transfer screen yet, so while marketplace checkout runs on MANUAL, print payments keep
 * using the gateway they used before (OPay, or Paystack / Avenz when PAYMENT_PROVIDER says so).
 */
export function activePrintCheckoutProvider(env: Record<string, string | undefined>): Exclude<SupportedProvider, "MANUAL"> {
  const active = activeCheckoutProvider(env);
  return active === "MANUAL" ? "OPAY" : active;
}

export function isSupportedProvider(provider: string): provider is SupportedProvider {
  return (SUPPORTED_PROVIDERS as readonly string[]).includes(provider);
}

export const PROVIDER_NAMES: Record<SupportedProvider, string> = { OPAY: "OPay", PAYSTACK: "Paystack", AVENZ: "Avenz Lab", MANUAL: "bank transfer" };

export function providerName(provider: string | null | undefined) {
  return provider && isSupportedProvider(provider) ? PROVIDER_NAMES[provider] : "our payment partner";
}
