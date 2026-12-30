import type { EventSnapshot } from "@infant-time/supabase/supabaseRepository";
import type { BabyEvent } from "@infant-time/shared/types";

interface FeedOptions {
  readCache?: () => Promise<EventSnapshot | undefined>;
  writeCache?: (snapshot: EventSnapshot) => void;
  synchronize: (previous?: EventSnapshot) => Promise<EventSnapshot | null>;
  show: (events: BabyEvent[]) => void;
  ready: () => void;
  revoked: () => void;
  failed: (error: unknown) => void;
}

// One feed belongs to one authorized user/baby selection for its entire lifetime.
export class EventFeed {
  private active = true;
  private revision = 0;
  private pending = false;
  private snapshot?: EventSnapshot;
  private inFlight?: Promise<void>;
  private timer?: ReturnType<typeof setTimeout>;
  private hydration: Promise<void>;

  constructor(private options: FeedOptions) {
    this.hydration = Promise.resolve().then(async () => {
      const cached = await options.readCache?.();
      if (!this.active || !cached) return;
      this.snapshot = cached;
      if (!this.revision) options.show(cached.events);
      options.ready();
    });
  }

  mutated() {
    this.revision++;
    this.schedule();
  }

  schedule = () => {
    if (!this.active || this.timer !== undefined) return;
    if (this.inFlight) {
      // One trailing pass covers every notice received since this request started.
      this.pending = true;
      return;
    }
    this.timer = setTimeout(() => void this.refresh(), 150);
  };

  refresh = () => {
    clearTimeout(this.timer);
    this.timer = undefined;
    if (!this.active) return Promise.resolve();
    this.pending = true;
    this.inFlight ??= Promise.resolve().then(async () => {
      try {
        await this.hydration;
        while (this.active && this.pending) {
          this.pending = false;
          const revision = this.revision;
          try {
            const next = await this.options.synchronize(this.snapshot);
            if (!this.active) return;
            if (!next) {
              this.dispose();
              this.options.revoked();
              return;
            }
            if (revision !== this.revision) {
              this.pending = true;
              continue;
            }
            // Only server-confirmed bytes may advance the version map or reach disk.
            if (next !== this.snapshot || revision) this.options.show(next.events);
            if (next !== this.snapshot) this.options.writeCache?.(next);
            this.snapshot = next;
            this.revision = 0;
            this.options.ready();
          } catch (error) {
            if (this.active) {
              this.options.failed(error);
              this.options.ready();
            }
          }
        }
      } finally {
        this.inFlight = undefined;
      }
    });
    return this.inFlight;
  };

  dispose() {
    this.active = false;
    clearTimeout(this.timer);
  }
}
