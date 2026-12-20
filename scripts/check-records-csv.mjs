import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' });
try {
  const { buildRecordsCsv } = await server.ssrLoadModule('/src/features/exports/recordsCsv.ts');
  const csv = buildRecordsCsv('아기, "이름"', [
    { eventType: 'meal', occurredAt: '2026-11-08T14:20:00Z', mealName: '두부죽', mealAmountG: 0,
      mealToppings: ['rice', 'custom:비트'], note: '반응, "좋음"\n둘째 줄' },
    { eventType: 'medicine', occurredAt: '2026-11-06T14:20:00Z', medicineName: ' =HYPERLINK("https://example.invalid")' },
  ], [
    { measuredAt: '2026-11-07T00:00:00Z', weightKg: 8.6, note: '＠주의' },
  ]);
  assert.equal(csv.charCodeAt(0), 0xfeff);
  assert.ok(csv.startsWith('\ufeff"아기","기록 종류"'));
  assert.ok(csv.indexOf('"이유식","2026-11-08') < csv.indexOf('"성장","2026-11-07"'));
  assert.ok(csv.indexOf('"성장","2026-11-07"') < csv.indexOf('"약","2026-11-06'));
  assert.ok(csv.includes('"아기, ""이름"""'));
  assert.ok(csv.includes('"반응, ""좋음""\n둘째 줄"'));
  assert.ok(csv.includes('"쌀 · 비트","0"'));
  assert.ok(csv.includes('"8.6"'));
  assert.ok(csv.includes(`"' =HYPERLINK(""https://example.invalid"")"`));
  assert.ok(csv.includes(`"'＠주의"`));
  console.log('PASS: Korean UTF-8 BOM, chronological rows, growth values, meal ingredients, quoted multiline text, formula protection');
} finally {
  await server.close();
}
