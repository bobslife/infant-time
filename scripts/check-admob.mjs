import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

const source = readFileSync('apps/web/src/components/ads/NativeAdMobBanner.tsx', 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});

// Run the real effect with a simulated native bridge and a manual clock.
async function mount(overrides = {}) {
  const events = {};
  const timers = new Map();
  const requests = [];
  const compact = new EventTarget();
  const document = new EventTarget();
  document.documentElement = { style: { setProperty() {}, removeProperty() {} } };
  const window = {
    matchMedia: () => compact,
    setTimeout(fn, delay) { timers.set(fn, delay); return fn; },
    clearTimeout(fn) { timers.delete(fn); },
  };
  let cleanup;
  const modules = {
    react: { useEffect(effect) { cleanup = effect(); } },
    '@capacitor-community/admob': {
      BannerAdPluginEvents: { FailedToLoad: 'failed', SizeChanged: 'size' },
      BannerAdPosition: {}, BannerAdSize: {}, MaxAdContentRating: {},
      AdMob: {
        async addListener(name, handler) { events[name] = handler; },
        async initialize() {},
        async requestConsentInfo() { return { canRequestAds: true }; },
        async showBanner(options) { requests.push(options); },
        async removeBanner() {},
        ...overrides,
      },
    },
  };
  const exports = {};
  runInNewContext(outputText, {
    exports, require: name => modules[name], window, document, queueMicrotask, console: { warn() {} },
  });
  exports.NativeAdMobBanner({ adId: 'test', isTesting: true });
  await setImmediate();
  async function advance(delay) {
    assert.deepEqual([...timers.values()], [delay]);
    const [fn] = timers.keys();
    timers.delete(fn);
    fn();
    await setImmediate();
  }
  return { events, timers, requests, advance, cleanup, document };
}

test('native load failures schedule one bounded retry at a time', async () => {
  const ad = await mount();
  for (const delay of [30000, 60000, 120000]) {
    ad.events.failed();
    ad.events.failed();
    await ad.advance(delay);
  }
  ad.events.failed();
  assert.equal(ad.requests.length, 4);
  assert.equal(ad.timers.size, 0);
  ad.cleanup();
});

test('recover from temporary consent errors without bypassing consent', async () => {
  let checks = 0;
  const ad = await mount({ async requestConsentInfo() {
    if (++checks === 1) throw new Error('offline');
    return { canRequestAds: true };
  } });
  assert.equal(ad.requests.length, 0);
  await ad.advance(30000);
  assert.equal(ad.requests.length, 1);
  assert.equal(ad.requests[0].npa, true);
  ad.cleanup();
  const blocked = await mount({ async requestConsentInfo() { return { canRequestAds: false }; } });
  assert.equal(blocked.requests.length, 0);
  assert.equal(blocked.timers.size, 0);
  blocked.cleanup();
});

test('stop retries after recovery, input focus or unmount', async () => {
  let calls = 0;
  const ad = await mount({ async showBanner() {
    if (++calls === 1) throw new Error('bridge unavailable');
  } });
  await ad.advance(30000);
  assert.equal(calls, 2);
  ad.events.failed();
  ad.events.size({ height: 50 });
  assert.equal(ad.timers.size, 0);
  ad.events.failed();
  ad.document.activeElement = { matches: () => true };
  ad.document.dispatchEvent(new Event('focusin'));
  assert.equal(ad.timers.size, 0);
  ad.document.activeElement = null;
  ad.document.dispatchEvent(new Event('focusout'));
  await setImmediate();
  assert.equal(calls, 3);
  ad.events.failed();
  ad.cleanup();
  ad.events.failed();
  assert.equal(ad.timers.size, 0);
});
