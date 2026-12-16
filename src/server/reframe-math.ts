import { frameGeometry } from "@/lib/captions";

export const COLS = 96;
export const ROWS = 54;

/**
 * Where is the action? Returns the horizontal centre (0..1) of the best crop window.
 * Motion between frames (people talking, moving) is the main signal, edge detail a weak one;
 * we slide a window as wide as the final crop across the frame and keep the position that
 * contains the most activity, so two speakers or a lone off-centre speaker both stay in shot.
 */
export function bestWindow(frames: Pick<Buffer, "length" | "readUInt8">[] | Buffer[], windowFrac: number): { fx: number; confidence: number } {
  if (windowFrac >= 0.98 || frames.length < 3) return { fx: 0.5, confidence: 0 };
  const motion = new Float64Array(COLS);
  const detail = new Float64Array(COLS);
  const f = frames as Buffer[];
  for (let t = 1; t < f.length; t++) {
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const i = y * COLS + x;
        motion[x] += Math.abs(f[t][i] - f[t - 1][i]);
        if (x < COLS - 1) detail[x] += Math.abs(f[t][i + 1] - f[t][i]);
      }
    }
  }
  const norm = (a: Float64Array) => {
    const m = Math.max(...a) || 1;
    return Array.from(a, (v) => v / m);
  };
  const mo = norm(motion);
  const de = norm(detail);
  const score = mo.map((v, x) => {
    const c = (x + 0.5) / COLS;
    const prior = 0.88 + 0.12 * Math.exp(-(((c - 0.5) / 0.38) ** 2)); // mild pull to the middle: corners rarely hold the subject
    return (v + 0.25 * de[x]) * prior;
  });
  // light smoothing
  const sm = score.map((_, x) => {
    let a = 0;
    let n = 0;
    for (let k = -2; k <= 2; k++) if (score[x + k] !== undefined) (a += score[x + k]), n++;
    return a / n;
  });
  const w = Math.max(2, Math.round(windowFrac * COLS));
  const pre = [0];
  for (const v of sm) pre.push(pre[pre.length - 1] + v);
  let best = -1;
  let bestAt = 0;
  let total = 0;
  const n = COLS - w + 1;
  for (let s = 0; s < n; s++) {
    const sum = pre[s + w] - pre[s];
    total += sum;
    if (sum > best) (best = sum), (bestAt = s);
  }
  const confidence = best / (total / n || 1);
  return { fx: (bestAt + w / 2) / COLS, confidence };
}

/** Convert a window centre into the editor's panX for a given frame geometry (zoom 1). */
export function panForFocus(fx: number, mediaAspect: number, aspect: "9:16" | "1:1" | "16:9", background: string) {
  const g = frameGeometry({ aspect, background, zoom: 1 }, mediaAspect);
  if (g.m <= 1.001) return 0;
  const wf = 1 / g.m;
  const left = Math.max(0, Math.min(1 - wf, fx - wf / 2));
  const pan = 100 * (1 - (2 * left) / (1 - wf));
  return Math.max(-100, Math.min(100, Math.round(pan)));
}

