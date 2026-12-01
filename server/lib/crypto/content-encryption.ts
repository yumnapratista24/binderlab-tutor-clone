import { Prisma } from "@prisma/client";
import { logger } from "@/lib/logger";
import { type EncryptionData, MessageEncryption } from "@/lib/crypto/encryption";

// Mapped copy of EncryptionData: interfaces don't satisfy Prisma's
// InputJsonValue (no index signature), type literals do.
export type EncryptionDataJson = { [K in keyof EncryptionData]: EncryptionData[K] };

/**
 * Raised when a write cannot be encrypted. Never caught inside this module:
 * with plaintext writes gone, swallowing it would store a message nobody can
 * ever read. `withErrorHandler` turns it into a 500 and reports it to Sentry.
 */
export class EncryptionUnavailableError extends Error {
  constructor(cause: unknown) {
    super(
      `Message content could not be encrypted: ${cause instanceof Error ? cause.message : String(cause)}`,
    );
    this.name = "EncryptionUnavailableError";
    this.cause = cause;
  }
}

export interface EncryptedContentFields {
  /**
   * Always `""` — the plaintext column is no longer written. Kept in the
   * payload (rather than left to call sites) so a single spread owns every
   * column that carries message content, and no write can reintroduce
   * plaintext by accident. `""` rather than null because `AgentMessage.content`
   * is NOT NULL; a row is "empty" when ciphertext is null too.
   */
  content: string;
  ciphertext: string | null;
  // Prisma.DbNull (not a raw null, which Prisma's nullable-Json input
  // rejects) when there is no ciphertext, so an update that blanks content
  // also clears any stale encryptionData — the key-rotation cron selects on
  // encryption_data IS NOT NULL and would otherwise retry the row forever.
  encryptionData: EncryptionDataJson | typeof Prisma.DbNull;
}

const EMPTY_ENCRYPTED_FIELDS: EncryptedContentFields = {
  content: "",
  ciphertext: null,
  encryptionData: Prisma.DbNull,
};

/**
 * Build every content-bearing column for a message write. Spread it into the
 * prisma `data` — do NOT also pass `content`, that is what this returns.
 *
 * Empty/null content is stored as no ciphertext at all (attachment-only sends
 * have nothing to protect), which is why `ciphertext IS NULL AND content = ''`
 * means "empty message" and not "lost plaintext".
 *
 * Throws [EncryptionUnavailableError] when the key env is missing or malformed.
 * That is deliberate: the plaintext fallback this used to have would now write
 * a permanently unreadable row.
 */
export function buildEncryptedContentFields(
  content: string | null | undefined,
): EncryptedContentFields {
  if (!content) {
    return EMPTY_ENCRYPTED_FIELDS;
  }
  try {
    return { content: "", ...MessageEncryption.encrypt(content) };
  } catch (error) {
    logger.error("Failed to encrypt message content — rejecting the write", {
      error: error instanceof Error ? error.message : String(error),
    });
    throw new EncryptionUnavailableError(error);
  }
}

/** Minimal shape of a row that may carry encrypted content. */
export interface EncryptableRow {
  content?: string | null;
  ciphertext?: string | null;
  encryptionData?: unknown;
}

/**
 * Resolve a row's plaintext content: decrypt `ciphertext` when present,
 * otherwise fall back to the stored plaintext `content` — rows written before
 * the contract phase still carry it. Reads never throw: one unreadable row
 * must not fail a whole message list.
 *
 * A decrypt failure is logged loudly, because since the contract phase there
 * is usually no plaintext left behind it and the message is simply lost.
 */
export function resolveMessageContent(
  row: EncryptableRow | null | undefined,
): string | null {
  if (!row) {
    return null;
  }
  if (row.ciphertext && MessageEncryption.isEncrypted(row.encryptionData)) {
    try {
      return MessageEncryption.decrypt(row.ciphertext, row.encryptionData);
    } catch (error) {
      logger.error("Failed to decrypt message content", {
        error: error instanceof Error ? error.message : String(error),
        // No plaintext column to fall back on => the body is unrecoverable
        // without fixing the key. Distinguishes "degraded" from "data loss".
        hasPlaintextFallback: Boolean(row.content),
      });
    }
  }
  return row.content ?? null;
}

/**
 * Return a copy of the row with `content` resolved to plaintext and the
 * `ciphertext`/`encryptionData` columns stripped, so full rows that get
 * spread into API responses or realtime payloads never carry ciphertext.
 * Rows from narrow selects that didn't fetch `ciphertext` pass through
 * unchanged.
 */
export function decryptContentRow<T extends EncryptableRow | null | undefined>(row: T): T {
  if (!row || row.ciphertext === undefined) {
    return row;
  }
  const { ciphertext, encryptionData, ...rest } = row;
  return { ...rest, content: resolveMessageContent(row) } as T;
}
