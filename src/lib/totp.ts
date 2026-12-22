import { createHmac, randomBytes, timingSafeEqual } from "crypto";

/** Códigos rotativos estándar (RFC 6238: SHA-1, 6 dígitos, 30 segundos). */
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const PERIOD_S = 30;

/** 160 bits, el tamaño que recomienda el estándar, en base32. */
export function generateTotpSecret(): string {
  // 256 es múltiplo de 32: el módulo no introduce sesgo.
  return Array.from(randomBytes(32), (b) => ALPHABET[b % 32]).join("");
}

function decodeBase32(secret: string): Buffer {
  let bits = "";
  for (const char of secret) bits += ALPHABET.indexOf(char).toString(2).padStart(5, "0");
  return Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)));
}

export function totpCode(secret: string, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const hash = createHmac("sha1", decodeBase32(secret)).update(counter).digest();
  const value = hash.readUInt32BE(hash[hash.length - 1] & 0xf) & 0x7fffffff;
  return String(value % 1_000_000).padStart(6, "0");
}

/** Paso de 30 s al que corresponde el código, o null. Acepta uno de margen a
 * cada lado, por relojes desajustados. */
export function matchTotp(secret: string, code: string, now = Date.now()): number | null {
  if (!/^\d{6}$/.test(code)) return null;
  const current = Math.floor(now / 1000 / PERIOD_S);
  for (const step of [current, current - 1, current + 1]) {
    if (timingSafeEqual(Buffer.from(totpCode(secret, step)), Buffer.from(code))) return step;
  }
  return null;
}
