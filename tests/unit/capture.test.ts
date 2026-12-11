import { beforeEach, expect, it, vi } from "vitest";
import {
  captureCurrentPage,
  observeActivePage,
} from "../../src/browser/capture";

const api = vi.hoisted(() => ({
  query: vi.fn(),
  request: vi.fn(),
  execute: vi.fn(),
  activated: { addListener: vi.fn(), removeListener: vi.fn() },
  updated: { addListener: vi.fn(), removeListener: vi.fn() },
  focused: { addListener: vi.fn(), removeListener: vi.fn() },
}));
vi.mock("wxt/browser", () => ({
  browser: {
    tabs: {
      query: api.query,
      onActivated: api.activated,
      onUpdated: api.updated,
    },
    windows: { WINDOW_ID_NONE: -1, onFocusChanged: api.focused },
    permissions: { request: api.request },
    scripting: { executeScript: api.execute },
  },
}));
const target = { tabId: 7, url: "https://reading.example/article" };
const tab = { id: 7, url: target.url, title: "A useful article" };
beforeEach(() => {
  vi.resetAllMocks();
  api.query.mockResolvedValue([tab]);
  api.request.mockResolvedValue(true);
  api.execute.mockResolvedValue([
    {
      result: { url: target.url, title: tab.title, sourceText: "Article text" },
    },
  ]);
});

it("requests only the current site before any asynchronous tab lookup", async () => {
  const saving = captureCurrentPage(target);
  expect(api.request).toHaveBeenCalledWith({
    origins: ["https://reading.example/*"],
  });
  expect(api.query).not.toHaveBeenCalled();
  await expect(saving).resolves.toMatchObject({ sourceText: "Article text" });
  expect(api.execute).toHaveBeenCalledWith({
    target: { tabId: 7 },
    func: expect.any(Function),
  });
});

it("uses a valid Chrome host pattern when the webpage has a port", async () => {
  const local = { tabId: 7, url: "http://127.0.0.1:8123/article" };
  api.query.mockResolvedValue([{ ...tab, url: local.url }]);
  api.execute.mockResolvedValue([]);
  await captureCurrentPage(local);
  expect(api.request).toHaveBeenCalledWith({ origins: ["http://127.0.0.1/*"] });
});

it.each([
  null,
  { tabId: 0, url: target.url },
  { tabId: 7, url: "chrome://extensions" },
  { tabId: 7, url: "invalid" },
])(
  "rejects an unavailable or restricted target without requesting access: %j",
  async (invalid) => {
    await expect(captureCurrentPage(invalid)).rejects.toThrow("HTTP(S)");
    expect(api.request).not.toHaveBeenCalled();
    expect(api.execute).not.toHaveBeenCalled();
  },
);

it("does not read or save a page when site access is denied", async () => {
  api.request.mockResolvedValue(false);
  await expect(captureCurrentPage(target)).rejects.toThrow("Allow access");
  expect(api.query).not.toHaveBeenCalled();
  expect(api.execute).not.toHaveBeenCalled();
});

it.each([
  { ...tab, id: 8 },
  { ...tab, url: "https://another.example/" },
  { ...tab, url: "https://reading.example/another-article" },
])(
  "refuses a page or tab changed during the permission prompt: %j",
  async (changed) => {
    api.query.mockResolvedValue([changed]);
    await expect(captureCurrentPage(target)).rejects.toThrow(
      "active page changed",
    );
    expect(api.execute).not.toHaveBeenCalled();
  },
);

it("keeps a safe link-only capture when an authorized site blocks extraction", async () => {
  api.execute.mockRejectedValue(new Error("Restricted document"));
  await expect(captureCurrentPage(target)).resolves.toEqual({
    url: tab.url,
    title: tab.title,
    sourceText: "",
    faviconUrl: null,
  });
});

it("rejects content from a navigation racing with script execution", async () => {
  api.execute.mockResolvedValue([
    {
      result: {
        url: "https://reading.example/new",
        title: "New",
        sourceText: "Different text",
      },
    },
  ]);
  await expect(captureCurrentPage(target)).rejects.toThrow(
    "page changed while saving",
  );
});

it("tracks tab changes, ignores stale replies, and stops observing on cleanup", async () => {
  let resolveInitial!: (tabs: (typeof tab)[]) => void;
  api.query.mockReturnValueOnce(
    new Promise((resolve) => {
      resolveInitial = resolve;
    }),
  );
  const changed = vi.fn();
  const stop = observeActivePage(changed);
  const refresh = api.activated.addListener.mock.calls[0]![0];
  refresh();
  await Promise.resolve();
  expect(changed).toHaveBeenLastCalledWith(target);
  resolveInitial([{ ...tab, id: 99 }]);
  await Promise.resolve();
  expect(changed).toHaveBeenCalledTimes(1);
  stop();
  refresh();
  await Promise.resolve();
  expect(changed).toHaveBeenCalledTimes(1);
  expect(api.activated.removeListener).toHaveBeenCalledWith(refresh);
  expect(api.updated.removeListener).toHaveBeenCalledWith(
    api.updated.addListener.mock.calls[0]![0],
  );
  expect(api.focused.removeListener).toHaveBeenCalledWith(
    api.focused.addListener.mock.calls[0]![0],
  );
});
