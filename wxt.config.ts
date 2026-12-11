import { defineConfig } from "wxt";

export default defineConfig({
  modules: ["@wxt-dev/module-react"],
  manifest: {
    name: "ReadSlot",
    description:
      "Make time for what matters. A local reading queue, reviewed notes, and follow-ups.",
    minimum_chrome_version: "116",
    permissions: [
      "sidePanel",
      "activeTab",
      "scripting",
      "storage",
      "alarms",
      "notifications",
    ],
    optional_host_permissions: ["http://*/*", "https://*/*"],
    action: { default_title: "Open ReadSlot" },
    icons: { 16: "icon-16.png", 48: "icon-48.png", 128: "icon-128.png" },
  },
});
