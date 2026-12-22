import assert from "node:assert/strict";
import { test } from "node:test";
import { fromLocal, toLocal } from "./localTime";

test("convierte entre hora local e instante, con y sin horario de verano", () => {
  assert.equal(fromLocal("2026-12-23T10:00", "America/New_York"), "2026-12-23T15:00:00.000Z");
  assert.equal(fromLocal("2026-07-01T10:00", "America/New_York"), "2026-07-01T14:00:00.000Z");
  assert.equal(toLocal(new Date("2026-12-23T03:30:00Z"), "America/New_York"), "2026-12-22T22:30");
  assert.equal(fromLocal("mañana", "America/New_York"), "");
});
