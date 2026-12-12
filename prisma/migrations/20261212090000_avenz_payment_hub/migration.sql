-- Avenz payment hub: Avenz Lab's own payment service, which runs the OPay checkout for every Avenz Lab product.
-- Additive only: one enum value. No existing row or behaviour changes; nothing uses it until PAYMENT_PROVIDER=AVENZ.
--   * PaymentProvider.AVENZ: attempts created with PAYMENT_PROVIDER=AVENZ.
--
-- Rollback: none needed (an unused enum value is harmless; Postgres cannot drop one without recreating the type).
ALTER TYPE "PaymentProvider" ADD VALUE IF NOT EXISTS 'AVENZ';
