/** Read server-sent events and invoke `onData` for each complete `data:` payload. */
export async function readSse(
  response: Response,
  onData: (payload: string) => void,
) {
  if (!response.body) throw new Error("The model returned an empty stream.");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  while (true) {
    const { done, value } = await reader.read();
    buffer += decoder.decode(value ?? new Uint8Array(), { stream: !done });
    const parts = buffer.split(/\r?\n\r?\n/);
    buffer = parts.pop() ?? "";
    for (const part of parts) emitDataLines(part, onData);
    if (done) break;
  }
  if (buffer.trim()) emitDataLines(buffer, onData);
}

function emitDataLines(block: string, onData: (payload: string) => void) {
  const payload = block
    .split(/\r?\n/)
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice(5).trimStart())
    .join("\n");
  if (payload) onData(payload);
}
