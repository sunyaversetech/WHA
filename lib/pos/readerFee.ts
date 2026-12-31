// What WHA charges a business for a card payment taken on a WHA card reader.
// Stripe bills WHA for these payments (about 1.65% + 10c for an Australian
// card, more for overseas cards), so the fee has to cover that. It is taken
// out of each payment by Stripe, and isn't returned when a payment is refunded.
export const READER_FEE = { percent: 1.9, fixed_cents: 10 } as const;
export const READER_FEE_TEXT = `${READER_FEE.percent}% + ${READER_FEE.fixed_cents}c`;

/** The smallest card payment Stripe takes in Australia. */
export const READER_MIN_CENTS = 50;

export const readerFee = (cents: number) => Math.round((cents * READER_FEE.percent) / 100) + READER_FEE.fixed_cents;
