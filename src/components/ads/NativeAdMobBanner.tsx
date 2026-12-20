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

let activeBannerOwner: symbol | null = null;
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
    document.documentElement.style.setProperty("--ad-space", `${reserved}px`);
  }).catch(error => {
    sizeListener = null;
    throw error;
  });
  return sizeListener;
}

export function NativeAdMobBanner({ adId, isTesting }: NativeAdMobBannerProps) {
  useEffect(() => {
    let owner: symbol | undefined;
    let disposed = false;
    const compact = window.matchMedia("(max-height: 565px)");
    function remove() {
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
      const request = Symbol("banner");
      owner = request;
      activeBannerOwner = request;
      void (async () => {
        await watchBannerSize();
        if (activeBannerOwner !== request || disposed) return;
        if (!await ensureAdMobConsent(isTesting)) return;
        await enqueueBannerOperation(async () => {
          if (activeBannerOwner !== request || disposed) return;
          await AdMob.showBanner({
            adId, adSize: BannerAdSize.ADAPTIVE_BANNER,
            position: BannerAdPosition.BOTTOM_CENTER, margin: 82,
            isTesting, npa: true,
          });
        });
      })().catch(error => console.warn("배너를 표시하지 못했습니다.", error));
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
