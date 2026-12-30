import { Capacitor } from "@capacitor/core";
import { App as CapacitorApp } from "@capacitor/app";

export const MIN_SUPPORTED_APP_VERSION = "1.0.11";

export interface AppUpdateState {
  currentVersion: string | null;
  isChecking: boolean;
  isRequired: boolean;
  updateUrl: string;
}

function parseVersion(version: string): number[] {
  return version
    .split(".")
    .map((part) => Number.parseInt(part, 10))
    .map((part) => (Number.isFinite(part) ? part : 0));
}

export function isVersionLessThan(current: string, minimum: string): boolean {
  const currentParts = parseVersion(current);
  const minimumParts = parseVersion(minimum);
  const length = Math.max(currentParts.length, minimumParts.length);

  for (let index = 0; index < length; index += 1) {
    const currentPart = currentParts[index] ?? 0;
    const minimumPart = minimumParts[index] ?? 0;

    if (currentPart < minimumPart) {
      return true;
    }

    if (currentPart > minimumPart) {
      return false;
    }
  }

  return false;
}

export function getUpdateUrl(): string {
  const platform = Capacitor.getPlatform();

  if (platform === "ios") {
    return import.meta.env.VITE_IOS_APP_STORE_URL?.trim() ||
      import.meta.env.NEXT_PUBLIC_IOS_APP_STORE_URL?.trim() ||
      "https://apps.apple.com/kr/app/id6767147432";
  }

  return "https://infant-time.vercel.app/";
}

export async function getInstalledAppVersion(): Promise<string | null> {
  const platform = Capacitor.getPlatform();
  if (platform !== "ios") {
    return null;
  }

  const info = await CapacitorApp.getInfo();
  return info.version || null;
}
