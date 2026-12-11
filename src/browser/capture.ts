import { browser } from "wxt/browser";
import type { Capture } from "../domain/library";

/** Active webpage metadata held in memory while the panel is open. */
export type CaptureTarget = { tabId: number; url: string };

function webpage(url: string) {
  try {
    const parsed = new URL(url);
    return ["https:", "http:"].includes(parsed.protocol) ? parsed : null;
  } catch {
    return null;
  }
}

/** Track the active webpage without reading content or persisting browsing history. */
export function observeActivePage(
  onChange: (target: CaptureTarget | null) => void,
): () => void {
  let alive = true;
  let generation = 0;
  const refresh = () => {
    const request = ++generation;
    void browser.tabs.query({ active: true, currentWindow: true }).then(
      ([tab]) => {
        if (!alive || request !== generation) return;
        onChange(
          tab?.id && tab.url && webpage(tab.url)
            ? { tabId: tab.id, url: tab.url }
            : null,
        );
      },
      () => {
        if (alive && request === generation) onChange(null);
      },
    );
  };
  const updated = (
    _tabId: number,
    change: { url?: string; status?: string },
  ) => {
    if (change.url || change.status === "complete") refresh();
  };
  const focused = (windowId: number) => {
    if (windowId !== browser.windows.WINDOW_ID_NONE) refresh();
  };
  browser.tabs.onActivated.addListener(refresh);
  browser.tabs.onUpdated.addListener(updated);
  browser.windows.onFocusChanged.addListener(focused);
  refresh();
  return () => {
    alive = false;
    browser.tabs.onActivated.removeListener(refresh);
    browser.tabs.onUpdated.removeListener(updated);
    browser.windows.onFocusChanged.removeListener(focused);
  };
}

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

/** Request this site's access within the Save gesture, then capture the unchanged active page. */
export async function captureCurrentPage(
  target: CaptureTarget | null,
): Promise<Capture> {
  const requested = target && webpage(target.url);
  if (
    !target ||
    !Number.isInteger(target.tabId) ||
    target.tabId <= 0 ||
    !requested
  )
    throw new Error(
      "Open a normal HTTP(S) webpage, then choose Save this page.",
    );
  // Keep this request before any await: Chrome requires the original Save gesture.
  const granted = await browser.permissions.request({
    origins: [`${requested.protocol}//${requested.hostname}/*`],
  });
  if (!granted)
    throw new Error(
      `Page not saved. Allow access to ${requested.hostname} when you choose Save this page.`,
    );
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  if (tab?.id !== target.tabId || tab.url !== target.url)
    throw new Error(
      "The active page changed while access was requested. Choose Save this page again.",
    );
  const metadata = {
    url: target.url,
    title: tab.title ?? target.url,
    sourceText: "",
    faviconUrl: tab.favIconUrl ?? null,
  };
  let result: ReturnType<typeof extractVisiblePage> | undefined;
  try {
    const results = await browser.scripting.executeScript({
      target: { tabId: target.tabId },
      func: extractVisiblePage,
    });
    result = results[0]?.result;
  } catch {
    return metadata;
  }
  if (result && result.url !== target.url)
    throw new Error(
      "The page changed while saving. Choose Save this page again.",
    );
  return { ...metadata, ...result };
}
