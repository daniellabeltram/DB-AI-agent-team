// Server-sent events from POST /api/console/chat, read with fetch + a stream reader (EventSource can't POST).
// Frames: `event: <name>\ndata: <JSON>\n\n`. Chunks can split a frame anywhere, so text is buffered.

export interface SseFrame {
  event: string;
  data: unknown;
}

/** Returns a feed function; call it with each decoded chunk, and once with `flush = true` at the end. */
export function createSseParser(onFrame: (frame: SseFrame) => void): (chunk: string, flush?: boolean) => void {
  let buffer = "";
  const emit = (raw: string) => {
    let event = "message";
    const data: string[] = [];
    for (const line of raw.split("\n")) {
      if (line.startsWith(":")) continue; // comment / keep-alive
      const i = line.indexOf(":");
      const field = i < 0 ? line : line.slice(0, i);
      const value = i < 0 ? "" : line.slice(i + 1).replace(/^ /, "");
      if (field === "event") event = value;
      else if (field === "data") data.push(value);
    }
    if (data.length === 0) return;
    try {
      onFrame({ event, data: JSON.parse(data.join("\n")) as unknown });
    } catch {
      // A malformed frame is ignored, never rendered.
    }
  };
  return (chunk, flush = false) => {
    buffer += chunk.replace(/\r\n?/g, "\n");
    let cut: number;
    while ((cut = buffer.indexOf("\n\n")) >= 0) {
      emit(buffer.slice(0, cut));
      buffer = buffer.slice(cut + 2);
    }
    if (flush && buffer.trim()) {
      emit(buffer);
      buffer = "";
    }
  };
}
