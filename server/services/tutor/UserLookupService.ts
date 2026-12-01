import { logger } from "@/lib/logger";
import { normalizeEmail, StudentRepository } from "@/repositories/student.repository";

export class InvalidLookupEmailError extends Error {
  constructor() {
    super("email must be a valid email address");
    this.name = "InvalidLookupEmailError";
  }
}

const MAX_EMAIL_LENGTH = 320;
const MAX_BATCH_SIZE = 100;
const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export class InvalidLookupEmailsError extends Error {
  constructor() {
    super(`emails must be an array of 1 to ${MAX_BATCH_SIZE} email addresses`);
    this.name = "InvalidLookupEmailsError";
  }
}

function trimValidEmail(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > MAX_EMAIL_LENGTH || !EMAIL_SHAPE.test(trimmed)) {
    return null;
  }
  return trimmed;
}

export interface UserLookupBatchEntry {
  email: string | null;
  binderUserId: string | null;
}

export class UserLookupService {
  static async resolveOrCreate(rawEmail: unknown): Promise<{ binderUserId: string }> {
    const trimmed = trimValidEmail(rawEmail);
    if (trimmed === null) throw new InvalidLookupEmailError();
    const student = await StudentRepository.upsertByEmail(normalizeEmail(trimmed));
    return { binderUserId: student.id };
  }

  static async lookupExisting(rawEmails: unknown): Promise<UserLookupBatchEntry[]> {
    if (!Array.isArray(rawEmails) || rawEmails.length === 0 || rawEmails.length > MAX_BATCH_SIZE) {
      throw new InvalidLookupEmailsError();
    }

    const entries = rawEmails.map((raw) => {
      const trimmed = trimValidEmail(raw);
      return {
        email: typeof raw === "string" ? raw.trim() : null,
        normalized: trimmed === null ? null : normalizeEmail(trimmed),
      };
    });

    const lookupKeys = [...new Set(entries.flatMap((e) => (e.normalized === null ? [] : [e.normalized])))];
    const idByEmail = new Map<string, string>();
    if (lookupKeys.length > 0) {
      const rows = await StudentRepository.findExistingByEmails(lookupKeys);
      for (const key of lookupKeys) {
        const row = rows.find((r) => r.email === key);
        if (row) idByEmail.set(key, row.id);
      }
    }

    const results = entries.map((e) => ({
      email: e.email,
      binderUserId: e.normalized === null ? null : (idByEmail.get(e.normalized) ?? null),
    }));

    logger.info("binderlab.user_lookup.batch", {
      requested: results.length,
      resolved: results.filter((r) => r.binderUserId !== null).length,
    });

    return results;
  }
}
