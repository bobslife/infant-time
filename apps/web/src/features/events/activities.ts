import type { BabyEvent, EventType, FeedingMethod } from "@infant-time/shared/types";

interface Activity {
  type: Exclude<EventType, "pee" | "poop">;
  method?: FeedingMethod;
  label: string;
  icon: string;
  color: string;
}

// Stable order keeps frequent actions in the same place after saving.
export const activities: Activity[] = [
  { type: "feed", method: "bottle", label: "분유", icon: "feeding", color: "#367cf5" },
  { type: "feed", method: "breast", label: "모유", icon: "breastfeed", color: "#ef759e" },
  { type: "meal", label: "이유식", icon: "babyfood", color: "#26ad82" },
  { type: "sleep", label: "수면", icon: "sleeping", color: "#8c74ea" },
  { type: "diaper", label: "기저귀", icon: "diaper", color: "#f6b543" },
  { type: "play", label: "놀이", icon: "play", color: "#ef8651" },
  { type: "bath", label: "목욕", icon: "bath", color: "#40bdd5" },
  { type: "medicine", label: "약", icon: "pill", color: "#dc6060" },
  { type: "temperature", label: "체온", icon: "thermometer", color: "#598d9c" },
  { type: "memo", label: "메모", icon: "memo", color: "#74829a" },
];

export function activityFor(event: BabyEvent) {
  const type = event.eventType === "pee" || event.eventType === "poop" ? "diaper" : event.eventType;
  return activities.find(item => item.type === type && (!item.method || item.method === (event.feedingMethod ?? "bottle")));
}
