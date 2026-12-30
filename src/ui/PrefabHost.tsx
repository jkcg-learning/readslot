import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { browser } from "wxt/browser";

const PREFAB_PAGE = "/prefab.html";
const PREFAB_PROTOCOL = "2026-01-26";
const MISSING_RENDERER = "The dashboard could not be shown.";

/** Packaged Prefab page hosted in a sandboxed iframe. */
export function PrefabHost({ prefab }: { prefab: unknown }) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const prefabRef = useRef(prefab);
  const [missing, setMissing] = useState(false);
  const [height, setHeight] = useState(360);
  prefabRef.current = prefab;

  useEffect(() => {
    let cancelled = false;
    void rendererAvailable().then((available) => {
      if (!cancelled) setMissing(!available);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useLayoutEffect(() => {
    if (missing) return;

    function onMessage(event: MessageEvent) {
      const frame = frameRef.current;
      if (!frame || event.source !== frame.contentWindow) return;
      const message = jsonRpc(event.data);
      if (!message) return;
      if (message.method === "ui/initialize" && message.id !== undefined) {
        frame.contentWindow?.postMessage(
          {
            jsonrpc: "2.0",
            id: message.id,
            result: hostInitializeResult(),
          },
          "*",
        );
        return;
      }
      if (message.method === "ping" && message.id !== undefined) {
        frame.contentWindow?.postMessage(
          { jsonrpc: "2.0", id: message.id, result: {} },
          "*",
        );
        return;
      }
      if (message.method === "ui/notifications/initialized") {
        sendToolResult(frame, prefabRef.current);
        return;
      }
      if (message.method === "ui/notifications/size-changed") {
        const next = sizeHeight(message.params);
        if (next !== null) setHeight(next);
      }
    }

    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [missing]);

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame || missing) return;
    sendToolResult(frame, prefab);
  }, [prefab, missing]);

  if (missing)
    return (
      <p className="prefab-missing" role="status">
        {MISSING_RENDERER}
      </p>
    );

  return (
    <iframe
      ref={frameRef}
      className="prefab-frame"
      title="Research dashboard"
      src={browser.runtime.getURL(PREFAB_PAGE)}
      sandbox="allow-scripts"
      style={{ height }}
    />
  );
}

async function rendererAvailable(): Promise<boolean> {
  try {
    const response = await fetch(browser.runtime.getURL(PREFAB_PAGE));
    return response.ok;
  } catch {
    return false;
  }
}

function hostInitializeResult() {
  return {
    protocolVersion: PREFAB_PROTOCOL,
    hostInfo: { name: "ReadSlot", version: "0.1.2" },
    hostCapabilities: {},
    hostContext: {
      theme: "light",
      displayMode: "inline",
      containerDimensions: { maxWidth: 420, maxHeight: 720 },
    },
  };
}

function sendToolResult(frame: HTMLIFrameElement, prefab: unknown) {
  frame.contentWindow?.postMessage(
    {
      jsonrpc: "2.0",
      method: "ui/notifications/tool-result",
      params: {
        content: [],
        structuredContent: prefab,
      },
    },
    "*",
  );
}

function jsonRpc(data: unknown): {
  method?: string;
  id?: string | number;
  params?: unknown;
} | null {
  if (!data || typeof data !== "object") return null;
  const record = data as {
    jsonrpc?: unknown;
    method?: unknown;
    id?: unknown;
    params?: unknown;
  };
  if (record.jsonrpc !== "2.0") return null;
  return {
    method: typeof record.method === "string" ? record.method : undefined,
    id:
      typeof record.id === "string" || typeof record.id === "number"
        ? record.id
        : undefined,
    params: record.params,
  };
}

function sizeHeight(params: unknown): number | null {
  if (!params || typeof params !== "object") return null;
  const height = (params as { height?: unknown }).height;
  if (typeof height !== "number" || !Number.isFinite(height) || height <= 0)
    return null;
  return Math.min(Math.ceil(height), 720);
}
