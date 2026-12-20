import { useEffect } from "react";
import {
  AdMob,
  BannerAdPluginEvents,
  BannerAdPosition,
  BannerAdSize,
  MaxAdContentRating,
} from "@capacitor-community/admob";

interface NativeAdMobBannerProps {
  adId: string;
  isTesting: boolean;
}

let initialized = false;
let consentPromise: Promise<boolean> | null = null;

const retryDelays = [30_000, 60_000, 120_000];
interface BannerOwner {
  failed: (error: unknown) => void;
  loaded: () => void;
}
let activeBannerOwner: BannerOwner | null = null;
let bannerOperation: Promise<void> = Promise.resolve();

function enqueueBannerOperation(operation: () => Promise<void>): Promise<void> {
  bannerOperation = bannerOperation.then(operation, operation);
  return bannerOperation;
}

async function ensureAdMobInitialized(isTesting: boolean) {
  if (initialized) {
    return;
  }

  await AdMob.initialize({
    initializeForTesting: isTesting,
    tagForChildDirectedTreatment: false,
    tagForUnderAgeOfConsent: false,
    maxAdContentRating: MaxAdContentRating.General,
  });
  initialized = true;
}

async function ensureAdMobConsent(isTesting: boolean): Promise<boolean> {
  if (consentPromise) {
    return consentPromise;
  }

  consentPromise = (async () => {
    await ensureAdMobInitialized(isTesting);

    let consentInfo = await AdMob.requestConsentInfo();
    if (!consentInfo.canRequestAds && consentInfo.isConsentFormAvailable) {
      consentInfo = await AdMob.showConsentForm();
    }

    return consentInfo.canRequestAds;
  })();

  try {
    return await consentPromise;
  } catch (error) {
    consentPromise = null;
    throw error;
  }
}

// The iOS plugin adds its view asynchronously, even after removeBanner() was
// called while a request was in flight. Keep one listener across tab changes.
let failureListener: Promise<unknown> | null = null;
function watchBannerFailures() {
  failureListener ??= AdMob.addListener(BannerAdPluginEvents.FailedToLoad, error => {
    activeBannerOwner?.failed(error);
  }).catch(error => {
    failureListener = null;
    throw error;
  });
  return failureListener;
}

let sizeListener: Promise<unknown> | null = null;
function watchBannerSize() {
  sizeListener ??= AdMob.addListener(BannerAdPluginEvents.SizeChanged, ({ height }) => {
    if (!activeBannerOwner) {
      if (height > 0) void enqueueBannerOperation(async () => {
        if (!activeBannerOwner) await AdMob.removeBanner();
      }).catch(() => undefined);
      return;
    }
    const reserved = Number.isFinite(height) && height > 0 ? Math.ceil(height) + 20 : 0;
    if (reserved > 0) activeBannerOwner.loaded();
    document.documentElement.style.setProperty("--ad-space", `${reserved}px`);
  }).catch(error => {
    sizeListener = null;
    throw error;
  });
  return sizeListener;
}

export function NativeAdMobBanner({ adId, isTesting }: NativeAdMobBannerProps) {
  useEffect(() => {
    let owner: BannerOwner | undefined;
    let retryTimer: number | undefined;
    function cancelRetry() {
      window.clearTimeout(retryTimer);
      retryTimer = undefined;
    }
    let disposed = false;
    const compact = window.matchMedia("(max-height: 565px)");
    function remove() {
      cancelRetry();
      if (!owner || activeBannerOwner !== owner) return;
      activeBannerOwner = null;
      document.documentElement.style.removeProperty("--ad-space");
      void enqueueBannerOperation(() => AdMob.removeBanner()).catch(() => undefined);
    }
    function sync() {
      if (disposed || compact.matches || document.activeElement?.matches("input, textarea, select, [contenteditable=true]")) {
        remove();
        return;
      }
      if (activeBannerOwner === owner) return;
      let retries = 0;
      const isCurrent = () => !disposed && activeBannerOwner === request;
      const request: BannerOwner = {
        failed(error) {
          if (!isCurrent() || retryTimer !== undefined) return;
          console.warn("배너를 표시하지 못했습니다.", error);
          if (retries >= retryDelays.length) return;
          retryTimer = window.setTimeout(() => {
            retryTimer = undefined;
            if (isCurrent()) void show();
          }, retryDelays[retries++]);
        },
        loaded() {
          cancelRetry();
          retries = 0;
        },
      };
      owner = request;
      activeBannerOwner = request;

      async function show() {
        try {
          await Promise.all([watchBannerSize(), watchBannerFailures()]);
          if (!isCurrent() || !await ensureAdMobConsent(isTesting)) return;
          await enqueueBannerOperation(async () => {
            if (!isCurrent()) return;
            await AdMob.showBanner({
              adId, adSize: BannerAdSize.ADAPTIVE_BANNER,
              position: BannerAdPosition.BOTTOM_CENTER, margin: 82,
              isTesting, npa: true,
            });
          });
        } catch (error) {
          request.failed(error);
        }
      }
      void show();
    }
    const afterBlur = () => queueMicrotask(sync);
    document.addEventListener("focusin", sync);
    document.addEventListener("focusout", afterBlur);
    compact.addEventListener("change", sync);
    sync();
    return () => {
      disposed = true;
      document.removeEventListener("focusin", sync);
      document.removeEventListener("focusout", afterBlur);
      compact.removeEventListener("change", sync);
      remove();
    };
  }, [adId, isTesting]);

  return null;
}
