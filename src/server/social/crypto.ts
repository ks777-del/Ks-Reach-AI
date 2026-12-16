import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { DATA_DIR } from "../paths";

/**
 * The one secret behind token encryption, OAuth state cookies, signed public links and login cookies.
 * Set TOKEN_ENCRYPTION_KEY (or AUTH_SECRET) in production. If neither is set, a random key is generated once
 * and kept in DATA_DIR/secret.key (shared by the web app and the worker), so local installs just work.
 */
let cached: Buffer | null = null;
export function secretKey(): Buffer {
  if (cached) return cached;
  const env = process.env.TOKEN_ENCRYPTION_KEY || process.env.AUTH_SECRET;
  if (env) return (cached = createHash("sha256").update(env).digest());
  const file = path.join(DATA_DIR, "secret.key");
  try {
    return (cached = createHash("sha256").update(readFileSync(file, "utf8").trim()).digest());
  } catch {
    const fresh = randomBytes(32).toString("hex");
    mkdirSync(DATA_DIR, { recursive: true });
    try {
      writeFileSync(file, fresh, { mode: 0o600, flag: "wx" });
    } catch {
      return (cached = createHash("sha256").update(readFileSync(file, "utf8").trim()).digest()); // lost a race with another process
    }
    return (cached = createHash("sha256").update(fresh).digest());
  }
}

/** AES-256-GCM, output `v1.<iv>.<tag>.<ciphertext>` (base64url). Empty in, empty out. */
export function encrypt(plain: string): string {
  if (!plain) return "";
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", secretKey(), iv);
  const body = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return ["v1", iv.toString("base64url"), c.getAuthTag().toString("base64url"), body.toString("base64url")].join(".");
}

export function decrypt(blob: string): string {
  if (!blob) return "";
  const [v, iv, tag, body] = blob.split(".");
  if (v !== "v1" || !iv || !tag || !body) throw new Error("Stored token is unreadable, please reconnect the account.");
  try {
    const d = createDecipheriv("aes-256-gcm", secretKey(), Buffer.from(iv, "base64url"));
    d.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([d.update(Buffer.from(body, "base64url")), d.final()]).toString("utf8");
  } catch {
    throw new Error("Couldn't decrypt the stored token (was the encryption key changed?). Reconnect the account.");
  }
}

export function sign(payload: string): string {
  return createHmac("sha256", secretKey()).update(payload).digest("base64url");
}

export function verifySig(payload: string, sig: string): boolean {
  const a = Buffer.from(sign(payload));
  const b = Buffer.from(sig);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Tamper-proof, expiring value for cookies: `<base64url json>.<sig>` */
export function seal(data: object, ttlSec: number): string {
  const body = Buffer.from(JSON.stringify({ ...data, exp: Math.floor(Date.now() / 1000) + ttlSec })).toString("base64url");
  return `${body}.${sign(body)}`;
}

export function unseal<T>(token: string | undefined): T | null {
  if (!token) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig || !verifySig(body, sig)) return null;
  try {
    const d = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    return d.exp > Date.now() / 1000 ? (d as T) : null;
  } catch {
    return null;
  }
}
