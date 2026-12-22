import assert from "node:assert/strict";
import { test } from "node:test";
import { generateTotpSecret, matchTotp, totpCode } from "./totp";

const RFC_SECRET = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"; // "12345678901234567890"

test("genera los códigos del RFC 6238", () => {
  for (const [seconds, code] of [[59, "287082"], [1111111109, "081804"], [1234567890, "005924"], [20000000000, "353130"]] as const) {
    assert.equal(totpCode(RFC_SECRET, Math.floor(seconds / 30)), code);
  }
});

test("acepta un paso de margen y rechaza lo demás", () => {
  const now = 1234567890_000;
  assert.equal(matchTotp(RFC_SECRET, "005924", now), 41152263);
  assert.equal(matchTotp(RFC_SECRET, "005924", now + 30_000), 41152263);
  assert.equal(matchTotp(RFC_SECRET, "005924", now + 60_000), null);
  assert.equal(matchTotp(RFC_SECRET, "5924", now), null);
  assert.match(generateTotpSecret(), /^[A-Z2-7]{32}$/);
});
