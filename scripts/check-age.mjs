import assert from "node:assert/strict";
import { testServer } from "./test-server.mjs";

const server = await testServer();
try {
  const { formatAge } = await server.ssrLoadModule("/packages/core/time.ts");
  const cases = [
    ["2026-03-30", "2026-03-30", 0, 1],
    ["2026-03-30", "2026-04-29", 0, 31],
    ["2026-03-30", "2026-04-30", 1, 32],
    ["2026-03-30", "2026-12-29", 8, 275],
    ["2026-03-30", "2026-12-30", 9, 276],
    ["2026-03-30", "2026-12-31", 9, 277],
    ["2026-01-31", "2026-02-28", 1, 29],
    ["2026-01-31", "2026-03-30", 1, 59],
    ["2026-01-31", "2026-03-31", 2, 60],
    ["2024-01-31", "2024-02-28", 0, 29],
    ["2024-01-31", "2024-02-29", 1, 30],
    ["2024-02-29", "2025-02-28", 12, 366],
    ["2025-12-31", "2026-01-01", 0, 2],
    ["2026-03-07", "2026-03-09", 0, 3],
  ];
  for (const [birth, date, months, days] of cases) {
    for (const time of ["00:00:00", "23:59:59"]) {
      assert.equal(formatAge(birth, new Date(`${date}T${time}`)),
        `생후 ${months}개월 · ${days}일째`, `${birth} to ${date} at ${time}`);
    }
  }
  console.log("PASS: calendar months, inclusive days, month ends, leap years and local midnight");
} finally {
  await server.close();
}
