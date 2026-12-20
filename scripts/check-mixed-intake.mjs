import { existsSync, readFileSync, readdirSync } from "node:fs";
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const server = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' });
try {
  const { SummaryCards } = await server.ssrLoadModule('/src/components/SummaryCards.tsx');
  const { buildDailySummary, buildSummary } = await server.ssrLoadModule('/src/features/events/useEvents.ts');
  const noop = () => {};
  const date = '2026-09-18';
  let id = 0;
  const event = (eventType, day = date, extra = {}) => ({
    id: String(++id), babyId: 'test', eventType, occurredAt: `${day}T10:00:00`, createdAt: `${day}T10:00:00`, ...extra,
  });
  const bottle = event('feed', date, { amountMl: 120 });
  const meal = event('meal', date, { mealAmountG: 60, mealName: '소고기 채소죽', mealToppings: ['rice', 'beef'] });
  const breast = event('feed', '2026-09-17', { feedingMethod: 'breast', breastLeftMinutes: 15 });
  const daily = buildDailySummary([bottle, meal, breast], date);
  assert.equal(daily.feedTotalMl, 120);
  assert.equal(daily.mealTotalG, 60);
  assert.equal(daily.breastMinutes, 0);
  assert.equal(buildDailySummary([breast], "2026-09-17").breastMinutes, 15);
  assert.equal(buildDailySummary([], date).mealCount, 0);
  const home = (events, gender = "boy") => renderToStaticMarkup(React.createElement(SummaryCards, {
    baby: { name: '테스트', gender, birthDate: '2026-01-01' }, events,
    feedIntervalMinutes: 180,
    summary: buildSummary(events, new Date(`${date}T12:00:00`)),
    onFeedIntervalChange: noop, onQuickAdd: noop, onWakeSleep: noop, onEndPlay: noop,
  }));
  const mixedHome = home([bottle, meal]);
  for (const gender of ["boy", "girl"]) {
    const path = "/images/default-profile-" + gender + ".png";
    assert.ok(home([bottle], gender).includes(`class="status-next" data-gender="${gender}"`));
    assert.ok(existsSync("public" + path));
    assert.ok(home([], gender).includes('src="' + path + '"'));
  }
  const { activities } = await server.ssrLoadModule("/src/features/events/activities.ts");
  assert.equal(activities.length, 10);
  assert.equal(new Set(activities.map(item => item.icon)).size, 10);
  const icons = new Set(activities.map(item => item.icon + ".svg"));
  for (const name of ["pee", "poo", "home", "pattern", "grow-up", "profile", "switch", "boy", "girl"]) {
    icons.add(name + ".svg");
  }
  assert.deepEqual(readdirSync("public/icons").filter(name => name.endsWith(".svg")).sort(), [...icons].sort());
  for (const asset of JSON.parse(readFileSync("public/manifest.json", "utf8")).icons) {
    assert.ok(existsSync("public" + asset.src), asset.src);
  }
  const quickIcons = html => [...html.matchAll(/src="\/icons\/([a-z-]+)\.svg"/g)].map(match => match[1]);
  assert.deepEqual(quickIcons(mixedHome), activities.map(item => item.icon));
  assert.deepEqual(quickIcons(home([])), quickIcons(mixedHome));
  assert.ok(mixedHome.indexOf("home-quick-grid") < mixedHome.indexOf("마지막 이유식"));
  assert.ok(mixedHome.includes('aria-expanded="false" aria-controls="feeding-interval"'));
  assert.ok(home([event("sleep")]).includes("시작 시간 수정"));
  for (const label of ['마지막 수유', '마지막 이유식', '오늘 수유', '오늘 이유식', '다음 수유 예측']) assert.ok(mixedHome.includes(label), label);
  assert.ok(!home([meal]).includes('다음 수유 예측'));
  assert.ok(!home([]).includes('마지막 수유'));
  assert.ok(!home([bottle]).includes('오늘 이유식'));
  assert.ok(mixedHome.indexOf('마지막 이유식') < mixedHome.indexOf('마지막 수유'));
  assert.equal((mixedHome.match(/오늘 이유식/g) ?? []).length, 1);
  assert.equal((mixedHome.match(/오늘 수유/g) ?? []).length, 1);
  assert.ok(mixedHome.includes('>1회<'));
  assert.ok(!mixedHome.includes('소고기 채소죽'));
  assert.ok(!mixedHome.includes('쌀'));
  assert.ok(!mixedHome.includes('소고기'));
  const { EventList } = await server.ssrLoadModule('/src/components/EventList.tsx');
  const recent = (events) => renderToStaticMarkup(React.createElement(EventList, { events, onEdit: noop, onDelete: noop }));
  const heading = (html) => html.match(/class="event-date-heading">(.*?)<\/div>/s)?.[1] ?? '';
  assert.ok(recent([bottle, meal]).includes("기록 종류 필터"));
  assert.ok(!recent([bottle]).includes("기록 종류 필터"));
  const mixedHeading = heading(recent([bottle, meal, { ...breast, occurredAt: `${date}T11:00:00` }]));
  for (const text of ['이유식 60g', '분유 120ml', '모유 15분']) assert.ok(mixedHeading.includes(text), text);
  assert.ok(!mixedHeading.includes('수면'));
  const zeroHeading = heading(recent([event('meal'), event('feed'), event('feed', date, { feedingMethod: 'breast' })]));
  assert.ok(!zeroHeading.includes('<span>'));
  assert.ok(recent([event('meal')]).includes('event-swipe'));
  const sleepHeading = heading(recent([event('sleep', date, { endedAt: `${date}T11:00:00` })]));
  assert.ok(sleepHeading.includes('수면 1시간'));
  assert.ok(!sleepHeading.includes('분유'));
  console.log('PASS: mixed intake, single record, zero amount, date range, empty state, home visibility');
} finally {
  await server.close();
}
