import { defineBackground } from "wxt/utils/define-background";
import { browser } from "wxt/browser";
import { reconcileReminders } from "../src/browser/reminders";

export default defineBackground(() => {
  let running = Promise.resolve();
  const reconcile = () => {
    running = running.then(reconcileReminders).catch(() => {
      console.warn(
        "ReadSlot could not reconcile reminders; reopen the panel to retry.",
      );
    });
  };
  browser.runtime.onInstalled.addListener(() => {
    void browser.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
    void browser.storage.session.setAccessLevel({
      accessLevel: "TRUSTED_CONTEXTS",
    });
    void browser.storage.local.setAccessLevel({
      accessLevel: "TRUSTED_CONTEXTS",
    });
    reconcile();
  });
  browser.runtime.onStartup.addListener(reconcile);
  browser.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === "readslot-next") reconcile();
  });
  browser.runtime.onMessage.addListener((message: unknown, sender) => {
    if (
      sender.id !== browser.runtime.id ||
      !sender.url?.startsWith(browser.runtime.getURL("/"))
    )
      return;
    if (
      typeof message === "object" &&
      message !== null &&
      "type" in message &&
      message.type === "library-changed"
    )
      reconcile();
  });
  browser.notifications.onClicked.addListener(() => {
    void browser.tabs.create({
      url: browser.runtime.getURL("/sidepanel.html"),
    });
  });
  reconcile();
});
