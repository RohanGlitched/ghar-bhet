// The board's "ask out loud" capsule: a small waveform beside the mic, the same
// bars as the visit page's voice capsule. It reads the live mic meter when one
// runs, moves while the board speaks its answer, and rests as a flat line otherwise.
import { meter, said as tts } from "./voice.js";

export function mountOrb(canvas, mic, panel) {
  const ctx = canvas?.getContext("2d");
  if (!ctx || !mic) return;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  let W = 0, H = 0, dpr = 1, lvl = 0, visible = true;
  const t0 = performance.now(), N = 18, smooth = new Float32Array(N);
  // colours come from the page tokens, so a re-skin needs no change here
  let colIdle = "", colListen = "", tick = 0;
  const readColours = () => { const cs = getComputedStyle(panel || canvas); colIdle = cs.getPropertyValue("--cap-ink").trim() || "gray"; colListen = cs.getPropertyValue("--accent-2").trim() || colIdle; };
  const size = () => { const r = canvas.getBoundingClientRect(); dpr = Math.min(2, devicePixelRatio || 1); W = r.width; H = r.height; canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); };
  size();
  if ("ResizeObserver" in window) new ResizeObserver(size).observe(canvas); else addEventListener("resize", size);
  if ("IntersectionObserver" in window) new IntersectionObserver(([e]) => (visible = e.isIntersecting)).observe(canvas);
  const seed = (i) => { const x = Math.sin(i * 12.9898 + 4.1) * 43758.5453; return x - Math.floor(x); };
  function frame(now) {
    requestAnimationFrame(frame);
    if (!W || !visible || document.hidden) return;
    const t = (now - t0) / 1000, listening = mic.classList.contains("on"), speaking = !!tts.speaking;
    const target = listening ? (meter.live ? meter.level : 0.4) : speaking ? 0.35 : 0;
    lvl += (target - lvl) * 0.18;
    panel?.style.setProperty("--lvl", lvl.toFixed(3));
    if (tick++ % 30 === 0) readColours();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const f = meter.live && listening ? meter.freq : null;
    const gap = W / N, bw = Math.max(2, Math.min(3, gap * 0.45)), mid = H / 2, maxH = H - 4;
    ctx.fillStyle = listening ? colListen : colIdle;
    for (let i = 0; i < N; i++) {
      let v;
      if (reduce.matches) v = listening || speaking ? 0.45 : 0.06;
      else if (f) { v = (f[2 + Math.floor(i * 1.6)] || 0) / 255; v = Math.pow(v, 1.3) * 1.15; }
      else if (listening) { const env = 0.55 + 0.45 * Math.sin(t * 3.2 + i * 0.5) * Math.sin(t * 1.15); v = Math.abs(env) * (0.35 + 0.65 * seed(i + Math.floor(t * 11))); }
      else if (speaking) v = 0.2 + 0.6 * (0.5 + 0.5 * Math.sin(t * 5.5 - i * 0.55)) * (0.6 + 0.4 * Math.sin(t * 1.7));
      else v = 0.06;
      smooth[i] += (Math.min(1, v) - smooth[i]) * 0.3;
      const h = Math.max(3, smooth[i] * maxH);
      ctx.globalAlpha = listening || speaking ? 1 : 0.35;
      const x = i * gap + (gap - bw) / 2;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(x, mid - h / 2, bw, h, bw / 2); else ctx.rect(x, mid - h / 2, bw, h);
      ctx.fill();
    }
  }
  requestAnimationFrame(frame);
}
