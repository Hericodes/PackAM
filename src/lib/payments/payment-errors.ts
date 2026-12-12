/**
 * Typed payment errors. Callers decide between "route to manual review" and "retry later" by error
 * class, never by matching words in a message. Messages must stay free of secrets and customer data.
 */

/** Any provider's authoritative record disagrees with PackAM's payment attempt. Routed to manual review. */
export class ProviderVerificationMismatchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProviderVerificationMismatchError";
  }
}

/** A provider answered but declined the request with an error code. Retryable; never proof of anything. */
export class ProviderRejectedError extends Error {
  constructor(readonly code: string, provider = "Provider") {
    super(`${provider} rejected the request (${code}).`);
    this.name = "ProviderRejectedError";
  }
}

/** A signed provider record disagrees with PackAM's payment attempt (reference, order, amount, currency or transaction). */
export class OpayVerificationMismatchError extends ProviderVerificationMismatchError {
  constructor(message: string) {
    super(message);
    this.name = "OpayVerificationMismatchError";
  }
}

/** Paystack's verified transaction disagrees with the attempt (reference, amount, currency or transaction id). */
export class PaystackVerificationMismatchError extends ProviderVerificationMismatchError {
  constructor(message: string) {
    super(message);
    this.name = "PaystackVerificationMismatchError";
  }
}

/** Paystack keys are missing, malformed, or live keys are used before live payments are approved. */
export class PaystackConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PaystackConfigurationError";
  }
}

/** Paystack could not be reached, timed out, or returned an unusable response. Safe to retry. */
export class PaystackProviderUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PaystackProviderUnavailableError";
  }
}

/** The Avenz payment hub's record disagrees with the attempt (reference, amount, currency or Avenz reference). */
export class AvenzVerificationMismatchError extends ProviderVerificationMismatchError {
  constructor(message: string) {
    super(message);
    this.name = "AvenzVerificationMismatchError";
  }
}

/** Avenz hub settings are missing, malformed, or a live key is set before live payments are approved. */
export class AvenzConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AvenzConfigurationError";
  }
}

/** The Avenz hub could not be reached, timed out, or returned an unusable response. Safe to retry. */
export class AvenzProviderUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AvenzProviderUnavailableError";
  }
}

/** OPay credentials or environment are missing or invalid. Operational, not a payment problem. */
export class OpayConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OpayConfigurationError";
  }
}

/** OPay could not be reached, timed out, or returned an unusable response. Safe to retry. */
export class OpayProviderUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OpayProviderUnavailableError";
  }
}

/** OPay answered but declined the request with a non-success code (e.g. an unknown reference). */
export class OpayProviderRejectedError extends ProviderRejectedError {
  constructor(code: string) {
    super(code, "OPay");
    this.name = "OpayProviderRejectedError";
  }
}

/**
 * A provider-verified success could not be finalized because PackAM's own records disagree with it
 * (amount, snapshot, or a different transaction already recorded). Money may be captured with no order.
 */
export class PaymentFinalizationMismatchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PaymentFinalizationMismatchError";
  }
}

/** The cart can't be paid for as it is (closed shop, unavailable or hidden item, mixed cart). Nothing was created. */
export class CartNotPayableError extends Error {
  constructor(readonly problems: string[]) {
    super(problems[0] ?? "Your cart can’t be paid for right now.");
    this.name = "CartNotPayableError";
  }
}

/** The chosen delivery speed can't be bought right now (off, unpriced, or not set up). Nothing was created; the speed is never switched. */
export class DeliveryTierUnavailableError extends Error {
  constructor(readonly tier: string, readonly label: string) {
    super(`${label} isn’t available right now.`);
    this.name = "DeliveryTierUnavailableError";
  }
}

/** An idempotency key was reused for a checkout with another delivery speed. Nothing was created or reused. */
export class CheckoutAttemptMismatchError extends Error {
  constructor() {
    super("This payment attempt was started for a different checkout.");
    this.name = "CheckoutAttemptMismatchError";
  }
}

export type RevisedCheckout = {
  subtotal: number;
  /** The chosen speed's fee as the server prices it now. */
  deliveryFee: number;
  total: number;
  /** The total the student had reviewed. */
  reviewedTotal: number;
  /** The delivery fee the student had reviewed; null when the request sent none (a checkout tab from before delivery tiers). */
  reviewedDeliveryFee?: number | null;
  /** The speed this breakdown is for: always the one the student chose, never another. A local union keeps this module pure. */
  deliveryTier?: "OYA" | "SHARP" | "CRUISE";
  deliveryTierLabel?: string;
  deliveryEtaMinMinutes?: number;
  deliveryEtaMaxMinutes?: number;
  /** Naira the promo code takes off the items at the new prices, and the code. Absent when no code was used. */
  discount?: number;
  promoCode?: string;
  /** Naira of the student's cashback this checkout would use now. Absent when none is used. */
  cashback?: number;
  lines: Array<{ cartItemId: string; name: string; quantity: number; unitPrice: number; total: number }>;
};

/** The server's total differs from the one the student reviewed. Nothing was created; show them the new breakdown. */
export class PriceChangedError extends Error {
  constructor(readonly revised: RevisedCheckout) {
    super("Prices changed since you reviewed your order.");
    this.name = "PriceChangedError";
  }
}

export type PaymentErrorClass =
  /** Genuine disagreement after verification: flag the attempt for operations review. */
  | "mismatch"
  /** The lifecycle already moved the attempt to review and alerted operations. */
  | "under_review"
  /** Configuration, network, provider or database trouble: report retryable, never flag. */
  | "transient";

export function classifyPaymentError(error: unknown): PaymentErrorClass {
  if (error instanceof ProviderVerificationMismatchError || error instanceof PaymentFinalizationMismatchError) return "mismatch";
  // Defined in the server-only print lifecycle, so it is recognised by name here.
  if (error instanceof Error && error.name === "PrintPaymentNeedsReviewError") return "under_review";
  return "transient";
}

/** Secret-free fields for logs: the error class and, for provider rejections, OPay's response code. */
export function describePaymentError(error: unknown) {
  if (error instanceof ProviderRejectedError) return { errorName: error.name, providerCode: error.code };
  return { errorName: error instanceof Error ? error.name : "UnknownError" };
}
