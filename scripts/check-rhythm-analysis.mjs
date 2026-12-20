import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

const server = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' });
try {
  const { RhythmAnalysisCards } = await server.ssrLoadModule('/src/components/RhythmAnalysisCards.tsx');
  const now = new Date();
  const at = (hour, minute = 0) => new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, minute).toISOString();
  let id = 0;
  const event = (eventType, hour, extra = {}) => ({
    id: String(++id), userId:'test', babyId:'baby', eventType, occurredAt:at(hour), createdAt:at(hour), ...extra,
  });
  const events = [
    event('feed', 7, { feedingMethod:'bottle', amountMl:120 }),
    event('feed', 10, { feedingMethod:'bottle', amountMl:130 }),
    event('feed', 8, { feedingMethod:'breast', breastLeftMinutes:10, breastRightMinutes:8 }),
    event('feed', 11, { feedingMethod:'breast', breastLeftMinutes:12, breastRightMinutes:10 }),
    event('meal', 9, { mealAmountG:90 }),
    event('meal', 13, { mealAmountG:100 }),
    event('sleep', 12, { endedAt:at(14) }),
    event('sleep', 17, { endedAt:at(19) }),
  ];
  const html = renderToStaticMarkup(React.createElement(RhythmAnalysisCards, { events }));
  for (const text of ['최근 7일','분유','모유','이유식','수면','250ml','40분','190g','4시간','오늘의 기록','현재 시각','8건','day-clock']) assert.ok(html.includes(text), text);
  assert.ok(!html.includes('7일 통합 그래프'));
  assert.ok(!html.includes('날짜별 총량'));
  assert.ok(!html.includes('선택한 날짜'));
  assert.ok(!html.includes('7일 평균과 비교'));
  assert.ok(!html.includes('<p class="eyebrow">리듬</p>'));
  assert.ok(html.indexOf('>총량</button>') < html.indexOf('>평균 간격</button>'));
  assert.ok(html.indexOf('오늘의 기록') < html.indexOf('최근 7일'));
  assert.ok(!html.includes('rhythm-day-detail') && !html.includes('리듬 신호'));
  const extra = renderToStaticMarkup(React.createElement(RhythmAnalysisCards, {
    events: [event('pee', 1), event('poop', 3), event('diaper', 5), event('memo', 7), event('sleep', -2)],
  }));
  assert.ok(extra.includes('5건') && extra.includes('기저귀') && !extra.includes('NaN'));
  assert.ok(extra.includes('data-start-minute="0"'));
  assert.ok(html.includes('rotate(105)" data-start-minute="420" data-end-minute="420"'));
  assert.ok(html.includes('data-start-minute="480" data-end-minute="498"'));
  assert.ok(html.includes('rotate(180)" data-start-minute="720" data-end-minute="840"'));
  assert.ok(html.includes('stroke-dasharray="120 1440"'));
  assert.ok(!html.includes('conic-gradient'));
  assert.ok(html.includes('촘촘모드로 전환'));
  assert.equal((html.match(/class="rhythm-analysis-switch"/g) ?? []).length, 1);
  globalThis.window = { localStorage: { getItem: key => key === 'infant-time-day-chart' ? 'packed' : null } };
  try {
    for (const size of [0, 1, 8]) {
      const packed = renderToStaticMarkup(React.createElement(RhythmAnalysisCards, { events: events.slice(0, size).reverse() }));
      assert.ok(packed.includes('오늘 24시간 파이 차트'));
      assert.ok(packed.includes('도넛모드로 전환'));
      assert.equal((packed.match(/class="clock-entry pie-slice"/g) ?? []).length, size);
      assert.ok(!/NaN|Infinity/.test(packed));
      assert.ok(!packed.includes("week-column"));
      if (size) assert.ok(packed.includes('data-start-minute="420"'));
      if (size === 8) assert.ok(packed.indexOf('분유 07:00') < packed.indexOf('모유 08:00'));
    }
    const overlap = renderToStaticMarkup(React.createElement(RhythmAnalysisCards, {
      events: [event("sleep", -2, { endedAt: at(6) }), event("bath", 2), event("memo", 2), event("memo", -1)],
    }));
    assert.equal((overlap.match(/class="clock-entry pie-slice"/g) ?? []).length, 3);
    assert.ok(!overlap.includes("수면 22:00 – 24:00"));
    assert.ok(overlap.includes("수면 00:00 – 06:00"));
    assert.ok(overlap.includes('data-lane="2"'));
    assert.ok(overlap.includes('stroke-dasharray="360 1440"'));
    const late = renderToStaticMarkup(React.createElement(RhythmAnalysisCards, {
      events: [event("memo", 0), event("bath", 23, { occurredAt: at(23, 59) }), event("play", 24)],
    }));
    assert.equal((late.match(/class="clock-entry pie-slice"/g) ?? []).length, 2);
    assert.ok(late.includes('stroke-dasharray="14 1440"') && late.includes('stroke-dasharray="15 1440"'));
  } finally {
    delete globalThis.window;
  }
  const timeline = renderToStaticMarkup(React.createElement(RhythmAnalysisCards, {
    events: [event('sleep', -5, { endedAt: at(6, 35) }), event('play', -2, { endedAt: at(0) }),
      event('play', 23, { endedAt: at(25) }), event('bath', 6), event('memo', 6), event('memo', 24)],
  }));
  assert.ok(timeline.includes('data-start-minute="0" data-end-minute="395"'));
  assert.ok(timeline.includes('data-start-minute="1380" data-end-minute="1440"'));
  assert.equal((timeline.match(/data-start-minute="360"/g) ?? []).length, 2);
  assert.equal((timeline.match(/class="clock-entry"/g) ?? []).length, 4);
  assert.equal((html.match(/rhythm-trend-day/g) ?? []).length, 28);
  for (const className of ['rhythm-series-bottle','rhythm-series-breast','rhythm-series-meal','rhythm-series-sleep']) assert.ok(html.includes(className), className);

  const appSource = readFileSync('src/App.tsx', 'utf8');
  assert.ok(appSource.indexOf('label: "홈"') < appSource.indexOf('label: "리듬"'));
  assert.ok(appSource.indexOf('label: "리듬"') < appSource.indexOf('label: "성장"'));
  assert.ok(appSource.indexOf('label: "성장"') < appSource.indexOf('label: "프로필"'));
  assert.ok(!appSource.includes('id: "analysis"'));
  assert.ok(appSource.includes('<RhythmAnalysisCards events={events} />'));
  const emptyHtml = renderToStaticMarkup(React.createElement(RhythmAnalysisCards, { events:[] }));
  assert.ok(emptyHtml.includes('최근 7일 기록이 없어요'));
  assert.ok(!emptyHtml.includes('trend-bars'));
  assert.ok(!emptyHtml.includes('리듬 신호'));
  const bottleOnlyHtml = renderToStaticMarkup(React.createElement(RhythmAnalysisCards, { events:events.filter(item => item.eventType === 'feed' && item.feedingMethod === 'bottle') }));
  assert.ok(bottleOnlyHtml.includes('rhythm-series-bottle'));
  assert.ok(!bottleOnlyHtml.includes('rhythm-series-breast'));
  assert.ok(!bottleOnlyHtml.includes('rhythm-series-meal'));
  assert.ok(!bottleOnlyHtml.includes('rhythm-series-sleep'));
  assert.equal((bottleOnlyHtml.match(/rhythm-trend-day/g) ?? []).length, 7);
  console.log('PASS: fixed seven-day rhythm, split bottle/breast, values above 28 bars, merged tab, four-tab navigation');
} finally {
  await server.close();
}
