import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { createServer } from 'vite';

const server = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' });
try {
  const { listSupabaseEvents, listSupabaseGrowthRecords } = await server.ssrLoadModule('/src/lib/storage/supabaseRepository.ts');
  const rows = Array.from({ length: 1235 }, (_, index) => ({
    id: `00000000-0000-4000-8000-${String(1235 - index).padStart(12, '0')}`,
    occurred_at: index < 800 ? '2026-11-08T09:00:00+00:00' : '2026-11-07T10:00:00+00:00',
    event_type: 'feed',
  }));

  function makeClient(allRows, { cap = 1000, legacy = false, dateColumn = 'occurred_at', moveFirstRow = false } = {}) {
    let requests = 0;
    const client = createClient('https://pagination.example.invalid', 'test-key', {
      auth: { persistSession: false },
      global: {
        fetch: async (requestUrl, init) => {
          requests += 1;
          const { searchParams } = new URL(requestUrl);
          assert.equal(searchParams.get('order'), `${dateColumn}.desc,id.desc`);
          assert.equal(searchParams.get('baby_id'), 'eq.test-baby');

          if (legacy && searchParams.get('select').split(',').includes('feeding_method')) {
            return Response.json({ code: '42703', message: 'feeding_method does not exist' }, { status: 400 });
          }

          const cursor = searchParams.get('or');
          let remaining = allRows;
          if (cursor) {
            const normalizedCursor = cursor.replaceAll(dateColumn, 'record_date');
            const match = normalizedCursor.match(/^\(record_date\.lt\.([^,]+),and\(record_date\.eq\.([^,]+),id\.lt\.([\da-f-]+)\)\)$/);
            assert.ok(match, cursor);
            const [, occurredAt, tieTime, id] = match;
            assert.equal(occurredAt, tieTime);
            const candidates = moveFirstRow
              ? [...allRows.slice(1), { ...allRows[0], [dateColumn]: '2026-11-06T10:00:00+00:00' }]
              : allRows;
            remaining = candidates.filter((row) =>
              row[dateColumn] < occurredAt || (row[dateColumn] === occurredAt && row.id < id),
            );
          }

          const page = remaining.slice(0, Math.min(cap, Number(searchParams.get('limit'))));
          const range = page.length ? `0-${page.length - 1}` : '*';
          const count = new Headers(init.headers).get('prefer') === 'count=exact' ? remaining.length : '*';
          return Response.json(page, { headers: { 'content-range': `${range}/${count}` } });
        },
      },
    });
    return { client, requestCount: () => requests };
  }

  const small = makeClient(rows.slice(0, 8));
  assert.equal((await listSupabaseEvents(small.client, 'test-baby')).length, 8);
  assert.equal(small.requestCount(), 1);

  for (const options of [{}, { cap: 173 }, { cap: 173, legacy: true }, { moveFirstRow: true }]) {
    const { client } = makeClient(rows, options);
    const records = await listSupabaseEvents(client, 'test-baby');
    assert.deepEqual(records.map((row) => row.id), rows.map((row) => row.id));
    assert.equal(records.at(-1).feedingMethod, 'bottle');
  }
  const growthRows = rows.map(({ id, occurred_at }) => ({ id, measured_at: occurred_at, weight_kg: 8.2 }));
  const growth = makeClient(growthRows, { cap: 173, dateColumn: 'measured_at' });
  const growthRecords = await listSupabaseGrowthRecords(growth.client, 'test-baby');
  assert.deepEqual(growthRecords.map((row) => row.id), growthRows.map((row) => row.id).reverse());

  console.log('PASS: 1,235 ordered event and growth records, repeated timestamps, lower API cap, legacy columns, small single-page request');
} finally {
  await server.close();
}
