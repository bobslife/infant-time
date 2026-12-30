import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { testServer } from "./test-server.mjs";

const server = await testServer();
try {
  const { listSupabaseBabies, listSupabaseEvents, listSupabaseGrowthRecords, syncSupabaseEvents } =
    await server.ssrLoadModule('/packages/supabase/supabaseRepository.ts');
  const rows = Array.from({ length: 1235 }, (_, index) => ({
    id: `00000000-0000-4000-8000-${String(1235 - index).padStart(12, '0')}`,
    baby_id: 'test-baby',
    occurred_at: index < 800 ? '2026-11-08T09:00:00+00:00' : '2026-11-07T10:00:00+00:00',
    event_type: 'feed',
  }));

  function makeClient(allRows, { cap = 1000, legacy = false, dateColumn = 'occurred_at', moveFirstRow = false, rpc, babyVisible = true } = {}) {
    let requests = 0;
    const client = createClient('https://pagination.example.invalid', 'test-key', {
      auth: { persistSession: false },
      global: {
        fetch: async (requestUrl, init) => {
          requests += 1;
          const { pathname, searchParams } = new URL(requestUrl);
          if (pathname.endsWith('/rpc/sync_baby_events')) {
            assert.equal(init.method, 'POST');
            const { p_baby_id, p_known } = JSON.parse(init.body);
            assert.equal(p_baby_id, 'test-baby');
            return rpc(p_known);
          }
          if (pathname.endsWith('/babies')) {
            assert.equal(searchParams.get('id'), 'eq.test-baby');
            return Response.json(babyVisible ? [{ id: 'test-baby' }] : []);
          }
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

  const baby = 'test-baby';
  const rpcClient = (rpc) => makeClient([], { rpc }).client;
  const initialVersions = Object.fromEntries(rows.map((row) => [row.id, '10']));
  const initial = await syncSupabaseEvents(rpcClient((known) => {
    assert.deepEqual(known, {});
    return Response.json({ changed: [...rows].reverse(), versions: initialVersions, deleted: [] });
  }), baby);
  assert.deepEqual(initial.events.map((row) => row.id), rows.map((row) => row.id));
  const inserted = { ...rows[0], id: '00000000-0000-4000-8000-000000000000', occurred_at: '2026-11-08T09:00:00.000001Z' };
  const edited = { ...rows[1], occurred_at: '2026-11-07T09:00:00Z', amount_ml: 120 };
  const updated = await syncSupabaseEvents(rpcClient((known) => {
    assert.deepEqual(known, initialVersions);
    return Response.json({
      changed: [edited, inserted],
      versions: { [edited.id]: '11', [inserted.id]: '11' },
      deleted: [rows[2].id],
    });
  }), baby, initial);
  assert.deepEqual(updated.events.map((row) => row.id), [inserted.id, rows[0].id, ...rows.slice(3).map((row) => row.id), edited.id]);
  assert.equal(updated.events.at(-1).amountMl, 120);
  assert.equal(updated.versions[rows[2].id], undefined);
  assert.equal(updated.versions[rows[3].id], '10');
  assert.equal(initial.versions[rows[2].id], '10');
  assert.equal(initial.events[1].occurredAt, rows[1].occurred_at);

  const unchanged = await syncSupabaseEvents(rpcClient((known) => {
    assert.deepEqual(known, updated.versions);
    return Response.json({ changed: [], versions: {}, deleted: [] });
  }), baby, updated);
  assert.equal(unchanged, updated);
  assert.equal(await syncSupabaseEvents(rpcClient(() => Response.json(null)), baby, updated), null);
  await assert.rejects(syncSupabaseEvents(rpcClient(() => Response.json({ code: '42501', message: 'denied' }, { status: 403 })), baby, updated),
    (error) => error.code === '42501');

  const missingRpc = () => Response.json({ code: 'PGRST202', message: 'Function not found' }, { status: 404 });
  const fallbackClient = makeClient(rows.slice(0, 3), { rpc: missingRpc }).client;
  const fallback = await syncSupabaseEvents(fallbackClient, baby, updated);
  assert.deepEqual(fallback.versions, {});
  assert.deepEqual(fallback.events.map((row) => row.id), rows.slice(0, 3).map((row) => row.id));
  assert.deepEqual(await syncSupabaseEvents(fallbackClient, baby, fallback), fallback);
  const restored = await syncSupabaseEvents(rpcClient((known) => {
    assert.deepEqual(known, {});
    return Response.json({ changed: [rows[0]], versions: { [rows[0].id]: '12' }, deleted: [] });
  }), baby, fallback);
  assert.deepEqual(restored.events.map((row) => row.id), [rows[0].id]);
  for (const babyVisible of [true, false]) {
    const empty = makeClient([], { rpc: missingRpc, babyVisible }).client;
    assert.deepEqual(await syncSupabaseEvents(empty, baby), babyVisible ? { events: [], versions: {} } : null);
  }

  const tables = [];
  let releaseOwnerRequest;
  const ownerRequest = new Promise((resolve) => { releaseOwnerRequest = resolve; });
  const listClient = createClient('https://pagination.example.invalid', 'test-key', {
    auth: { persistSession: false },
    global: { fetch: async (url) => {
      const table = new URL(url).pathname.split('/').pop();
      tables.push(table);
      if (table === 'baby_members') return Response.json([{ baby_id: 'shared' }]);
      if (tables.length === 1) {
        await ownerRequest;
        return Response.json([{ id: 'owned' }]);
      }
      return Response.json([{ id: 'shared' }]);
    } },
  });
  const babyList = listSupabaseBabies(listClient, 'test-owner');
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(tables, ['babies', 'baby_members']);
  releaseOwnerRequest();
  assert.deepEqual((await babyList).map(({ id }) => id), ['owned', 'shared']);

  console.log('PASS: pagination, ordered event deltas, revocation, RPC fallback/recovery, parallel baby reads');
} finally {
  await server.close();
}
