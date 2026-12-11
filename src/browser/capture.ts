import { browser } from "wxt/browser";
import type { Capture } from "../domain/library";

function extractVisiblePage() {
  const root = (
    document.querySelector("article") ??
    document.querySelector("main") ??
    document.body
  ).cloneNode(true) as HTMLElement;
  root
    .querySelectorAll(
      'script,style,form,input,textarea,select,nav,footer,header,[hidden],[aria-hidden="true"],[contenteditable],iframe,noscript,svg',
    )
    .forEach((node) => node.remove());
  return {
    url: location.href,
    title: document.title,
    sourceText: (root.textContent ?? "")
      .replace(/[ \t]+/g, " ")
      .replace(/\n\s*\n\s*\n/g, "\n\n")
      .trim()
      .slice(0, 100_000),
  };
}

/** Capture only the active authorized webpage; metadata remains usable if extraction fails. */
export async function captureCurrentPage(): Promise<Capture> {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !tab.url)
    throw new Error(
      "Click the ReadSlot toolbar icon on this page, then choose Save page to grant access.",
    );
  if (!/^https?:\/\//.test(tab.url))
    throw new Error(
      "Chrome restricts this page. Open a normal HTTP(S) webpage to save it.",
    );
  try {
    const results = await browser.scripting.executeScript({
      target: { tabId: tab.id },
      func: extractVisiblePage,
    });
    return {
      ...(results[0]?.result ?? {
        url: tab.url,
        title: tab.title ?? tab.url,
        sourceText: "",
      }),
      faviconUrl: tab.favIconUrl ?? null,
    };
  } catch {
    return {
      url: tab.url,
      title: tab.title ?? tab.url,
      sourceText: "",
      faviconUrl: tab.favIconUrl ?? null,
    };
  }
}
