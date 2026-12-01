// Unified diff for proposals (docs/04 §3: "the function computes a unified diff against baseCommitSha").
// The console shows it as escaped text only. Line-based Myers diff with a cap on edit distance; past the
// cap the file is shown as fully replaced (still correct, just less compact).

const CONTEXT = 3;
const MAX_EDIT_DISTANCE = 4000;
/** Marks a last line that has no trailing newline (inputs never contain NUL: binary is refused earlier). */
const NO_EOL = "\u0000";

export type DiffOp = { kind: " " | "-" | "+"; line: string };

function splitLines(text: string): string[] {
  if (text === "") return [];
  if (text.endsWith("\n")) return text.slice(0, -1).split("\n");
  const lines = text.split("\n");
  lines[lines.length - 1] += NO_EOL;
  return lines;
}

/** Myers shortest edit script, or null when the edit distance exceeds the cap. */
function myers(a: string[], b: string[]): DiffOp[] | null {
  const n = a.length, m = b.length, max = Math.min(n + m, MAX_EDIT_DISTANCE);
  const offset = max + 1;
  const v = new Int32Array(2 * max + 3);
  const trace: Int32Array[] = [];
  for (let d = 0; d <= max; d++) {
    trace.push(v.slice());
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && v[offset + k - 1]! < v[offset + k + 1]!) ? v[offset + k + 1]! : v[offset + k - 1]! + 1;
      let y = x - k;
      while (x < n && y < m && a[x] === b[y]) { x++; y++; }
      v[offset + k] = x;
      if (x >= n && y >= m) return backtrack(trace, a, b, offset);
    }
  }
  return null;
}

function backtrack(trace: Int32Array[], a: string[], b: string[], offset: number): DiffOp[] {
  const ops: DiffOp[] = [];
  let x = a.length, y = b.length;
  for (let d = trace.length - 1; d >= 0; d--) {
    const v = trace[d]!;
    const k = x - y;
    const prevK = k === -d || (k !== d && v[offset + k - 1]! < v[offset + k + 1]!) ? k + 1 : k - 1;
    const prevX = v[offset + prevK]!;
    const prevY = prevX - prevK;
    while (x > prevX && y > prevY) { ops.push({ kind: " ", line: a[x - 1]! }); x--; y--; }
    if (d > 0) {
      if (x === prevX) ops.push({ kind: "+", line: b[y - 1]! });
      else ops.push({ kind: "-", line: a[x - 1]! });
    }
    x = prevX; y = prevY;
  }
  return ops.reverse();
}

function lineOps(before: string, after: string): DiffOp[] {
  const a = splitLines(before), b = splitLines(after);
  return myers(a, b) ?? [...a.map((line) => ({ kind: "-" as const, line })), ...b.map((line) => ({ kind: "+" as const, line }))];
}

/** Line ops between two texts (exported for tests). Lines without a trailing newline end in NUL. */
export function diffLines(before: string, after: string): DiffOp[] {
  return lineOps(before, after);
}

/**
 * A unified diff for one file. `before` is null for a created file, `after` null for a deleted one.
 * Returns "" when nothing changed.
 */
export function unifiedDiff(path: string, before: string | null, after: string | null): string {
  if (before !== null && after !== null && before === after) return "";
  const ops = lineOps(before ?? "", after ?? "");
  const out = [
    `diff --git a/${path} b/${path}`,
    ...(before === null ? ["new file mode 100644"] : after === null ? ["deleted file mode 100644"] : []),
    `--- ${before === null ? "/dev/null" : `a/${path}`}`,
    `+++ ${after === null ? "/dev/null" : `b/${path}`}`,
  ];

  // 1-based line numbers before each op.
  const pos: { o: number; n: number }[] = [];
  let o = 1, n = 1;
  for (const op of ops) {
    pos.push({ o, n });
    if (op.kind !== "+") o++;
    if (op.kind !== "-") n++;
  }

  // Hunks: CONTEXT lines around each change, merged when they touch.
  const ranges: { s: number; e: number }[] = [];
  ops.forEach((op, i) => {
    if (op.kind === " ") return;
    const s = Math.max(0, i - CONTEXT), e = Math.min(ops.length, i + CONTEXT + 1);
    const last = ranges[ranges.length - 1];
    if (last && s <= last.e) last.e = Math.max(last.e, e);
    else ranges.push({ s, e });
  });

  for (const { s, e } of ranges) {
    const slice = ops.slice(s, e);
    const oldCount = slice.filter((x) => x.kind !== "+").length;
    const newCount = slice.filter((x) => x.kind !== "-").length;
    const oldStart = oldCount === 0 ? pos[s]!.o - 1 : pos[s]!.o;
    const newStart = newCount === 0 ? pos[s]!.n - 1 : pos[s]!.n;
    out.push(`@@ -${oldStart},${oldCount} +${newStart},${newCount} @@`);
    for (const x of slice) {
      if (x.line.endsWith(NO_EOL)) out.push(`${x.kind}${x.line.slice(0, -1)}`, "\\ No newline at end of file");
      else out.push(`${x.kind}${x.line}`);
    }
  }
  return out.join("\n") + "\n";
}
