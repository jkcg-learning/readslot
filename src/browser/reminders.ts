import { browser } from "wxt/browser";
import { reminders } from "../domain/library";
import { loadLibrary } from "../storage/library";

/** Rebuild the next alarm and batch missed reminders; markers prevent duplicate catch-up delivery. */
export async function reconcileReminders() {
  const library = await loadLibrary();
  const stored = await browser.storage.local.get("deliveredReminders");
  const delivered = Array.isArray(stored.deliveredReminders)
    ? stored.deliveredReminders.filter(
        (value): value is string => typeof value === "string",
      )
    : [];
  const candidates = reminders(library).filter(
    (entry) => !delivered.includes(entry.key),
  );
  const now = Date.now();
  const due = candidates.filter((entry) => entry.at <= now);
  if (due.length) {
    const permission = await browser.notifications.getPermissionLevel();
    if (permission === "granted") {
      await browser.notifications.create("readslot-due", {
        type: "basic",
        iconUrl: browser.runtime.getURL("/icon-128.png"),
        title:
          due.length === 1
            ? "A reading slot is waiting"
            : `${due.length} reading follow-ups are waiting`,
        message:
          due.length === 1
            ? due[0]!.title
            : "Open ReadSlot to pick your next step.",
      });
      await browser.storage.local.set({
        deliveredReminders: [
          ...delivered,
          ...due.map((entry) => entry.key),
        ].slice(-1000),
      });
    }
  }
  await browser.alarms.clear("readslot-next");
  const future = candidates.find((entry) => entry.at > now);
  if (future) await browser.alarms.create("readslot-next", { when: future.at });
}
