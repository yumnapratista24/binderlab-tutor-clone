import crypto from "crypto";
import { encryptionKey, env } from "@/lib/env";

const ALGORITHM = "aes-256-gcm";
const KEY_LENGTH = 32;
const IV_LENGTH = 16;

export interface EncryptionData {
  iv: string;
  authTag: string;
  keyVersion: number;
}

export class MessageEncryption {
  private static getCurrentKeyVersion(): number {
    return env().messageEncryptionKeyVersion || 1;
  }

  private static getEncryptionKey(version?: number): Buffer {
    const keyVersion = version || this.getCurrentKeyVersion();
    const envKey = `NUXT_MESSAGE_ENCRYPTION_KEY_V${keyVersion}`;
    const key = encryptionKey(keyVersion);

    if (!key) {
      throw new Error(`Encryption key not found: ${envKey}`);
    }

    const keyBuffer = Buffer.from(key, "hex");

    if (keyBuffer.length !== KEY_LENGTH) {
      throw new Error(
        `Invalid key length for ${envKey}: expected ${KEY_LENGTH} bytes (64 hex chars), got ${keyBuffer.length} bytes`,
      );
    }

    return keyBuffer;
  }

  static encrypt(text: string): {
    ciphertext: string;
    encryptionData: EncryptionData;
  } {
    const keyVersion = this.getCurrentKeyVersion();
    const key = this.getEncryptionKey(keyVersion);
    const iv = crypto.randomBytes(IV_LENGTH);
    const cipher = crypto.createCipheriv(ALGORITHM, key, iv);

    let encrypted = cipher.update(text, "utf8", "hex");
    encrypted += cipher.final("hex");

    const authTag = cipher.getAuthTag();

    return {
      ciphertext: encrypted,
      encryptionData: {
        iv: iv.toString("hex"),
        authTag: authTag.toString("hex"),
        keyVersion,
      },
    };
  }

  static decrypt(ciphertext: string, encryptionData: EncryptionData | any): string {
    if (!this.isEncrypted(encryptionData)) {
      throw new Error("Invalid encryption data: missing iv or authTag");
    }

    const keyVersion = encryptionData.keyVersion || 1;
    const key = this.getEncryptionKey(keyVersion);

    const iv = Buffer.from(encryptionData.iv, "hex");
    const authTag = Buffer.from(encryptionData.authTag, "hex");

    const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
    decipher.setAuthTag(authTag);

    let decrypted = decipher.update(ciphertext, "hex", "utf8");
    decrypted += decipher.final("utf8");

    return decrypted;
  }

  static isEncrypted(encryptionData: any): encryptionData is EncryptionData {
    return !!(
      encryptionData &&
      typeof encryptionData === "object" &&
      typeof encryptionData.iv === "string" &&
      typeof encryptionData.authTag === "string" &&
      typeof encryptionData.keyVersion === "number"
    );
  }
}
