import { Capacitor, registerPlugin } from "@capacitor/core";
import type { EventSummary } from "@infant-time/core/summary";
import type { BabyEvent, BabyProfile } from "@infant-time/shared/types";
import { buildWidgetSummary, type WidgetSummaryPayload } from "./summary";

interface WidgetBridgePlugin {
  saveSummary(options: { summary: WidgetSummaryPayload }): Promise<void>;
  clearSummary(): Promise<void>;
}

const WidgetBridge = registerPlugin<WidgetBridgePlugin>("WidgetBridge");

let lastPayloadSignature: string | null = null;
let lastSyncedEvents: BabyEvent[] | null = null;

export async function syncWidgetSummary(
  summary: EventSummary,
  events: BabyEvent[],
  baby: BabyProfile,
  feedIntervalMinutes: number,
) {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== "ios") {
    return;
  }

  const payload = buildWidgetSummary(summary, events, baby, feedIntervalMinutes);
  const { updatedAt: _timestamp, ...values } = payload;
  const signature = JSON.stringify(values);
  // A successful refetch can have unchanged content. Advance the displayed
  // sync time for a new event list, but not for a timer-only render.
  if (signature === lastPayloadSignature && events === lastSyncedEvents) return;
  await WidgetBridge.saveSummary({ summary: payload });
  lastPayloadSignature = signature;
  lastSyncedEvents = events;
}

export async function clearWidgetSummary() {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== "ios") {
    return;
  }

  lastPayloadSignature = null;
  lastSyncedEvents = null;
  await WidgetBridge.clearSummary();
}
