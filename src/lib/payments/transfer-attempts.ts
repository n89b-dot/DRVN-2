/**
 * How many times the transfer worker tries a seller's transfer before it
 * hands it to DRVN (record_transfer_recovery sets attempts to at least
 * this). A failed transfer below it is waiting for a scheduled retry;
 * at or over it, DRVN is looking into it. claim_transfer_intents takes the
 * same number as its default.
 */
export const TRANSFER_MAX_ATTEMPTS = 8;
