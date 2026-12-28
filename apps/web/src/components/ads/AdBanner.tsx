import { Capacitor } from "@capacitor/core";
import { AdsenseBanner } from "./AdsenseBanner";
import { NativeAdMobBanner } from "./NativeAdMobBanner";

type AdPlacement = "home-bottom" | "growth-bottom" | "profile-bottom";
const mode = String(import.meta.env.VITE_AD_MODE || import.meta.env.NEXT_PUBLIC_AD_MODE || "off").trim().toLowerCase();
export const nativeAds = mode === "admob" && Capacitor.isNativePlatform();

function sponsorUrl(value?: string) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

const sponsor = {
  title: import.meta.env.VITE_SPONSOR_TITLE?.trim(),
  brand: import.meta.env.VITE_SPONSOR_BRAND?.trim(),
  href: sponsorUrl(import.meta.env.VITE_SPONSOR_URL),
};

const defaultAdMobBannerId = "ca-app-pub-7377226666674587/1204236224";

function getEnv(key: keyof ImportMetaEnv): string {
  return String(import.meta.env[key] ?? "");
}

function getAdMobBannerId(placement: AdPlacement): string {
  const key = placement.toUpperCase().replace("-", "_");
  const sharedId = getEnv(`VITE_ADMOB_BANNER_${key}`) || getEnv(`NEXT_PUBLIC_ADMOB_BANNER_${key}`);
  return Capacitor.getPlatform() === "ios"
    ? getEnv(`VITE_ADMOB_IOS_BANNER_${key}`) || sharedId || defaultAdMobBannerId
    : sharedId;
}

export function AdBanner({ placement, suspended = false }: { placement: AdPlacement; suspended?: boolean }) {
  // A booked home placement replaces, rather than stacks with, a network banner.
  if (placement === "home-bottom" && (mode === "sponsor" || mode === "admob") &&
      sponsor.title && sponsor.brand && sponsor.href) {
    return (
      <aside className="sponsor-slot" aria-label="제휴 광고">
        <div><span>광고 · {sponsor.brand}</span><strong>{sponsor.title}</strong></div>
        <a href={sponsor.href} target="_blank" rel="sponsored noopener noreferrer" referrerPolicy="no-referrer"
          aria-label={`${sponsor.brand} 광고 자세히 보기 (새 창)`}>보기 ↗</a>
      </aside>
    );
  }
  if (mode === "adsense" && !Capacitor.isNativePlatform() && placement === "home-bottom") {
    const client = getEnv("VITE_ADSENSE_CLIENT") || getEnv("NEXT_PUBLIC_ADSENSE_CLIENT");
    const slot = getEnv("VITE_ADSENSE_SLOT_HOME_BOTTOM") || getEnv("NEXT_PUBLIC_ADSENSE_SLOT_HOME_BOTTOM");
    if (!/^ca-pub-\d+$/.test(client) || !/^\d+$/.test(slot)) return null;
    return <aside className="network-slot" aria-label="광고"><span>광고</span><AdsenseBanner client={client} slot={slot} /></aside>;
  }
  if (!nativeAds || suspended) return null;
  const adId = getAdMobBannerId(placement);
  const testing = getEnv("VITE_ADMOB_TESTING") || getEnv("NEXT_PUBLIC_ADMOB_TESTING");
  return adId ? <NativeAdMobBanner adId={adId} isTesting={testing === "1" || testing === "true"} /> : null;
}
