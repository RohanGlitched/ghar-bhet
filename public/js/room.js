// Room mode on the nurse's board: a big QR that puts every phone in the room on this board.
// Phones that open /visit?room=<code> save into the same session as /anm?room=<code>.
import { roomCode, esc } from "./ui.js";

const CODES = Array.from({ length: 20 }, (_, i) => `jury${i + 1}`);
const qrSVG = (rows) => {
  const n = rows.length, q = 4, size = n + q * 2;
  let d = "";
  rows.forEach((r, y) => { for (let x = 0; x < n; x++) if (r[x] === "1") d += `M${x + q} ${y + q}h1v1h-1z`; });
  return `<svg viewBox="0 0 ${size} ${size}" role="img" aria-label="QR code for the room link" shape-rendering="crispEdges"><rect width="${size}" height="${size}" fill="#fff"/><path d="${d}" fill="#111"/></svg>`;
};
function nextCode() {
  let i = 0;
  try { i = (+localStorage.getItem("gb-room-next") || 0) % CODES.length; localStorage.setItem("gb-room-next", String(i + 1)); } catch {}
  return CODES[i];
}

export function mountRoom(host) {
  const code = roomCode();
  const btn = document.createElement("button");
  btn.type = "button"; btn.className = "room-btn";
  btn.innerHTML = code
    ? `<span class="rb-dot" aria-hidden="true"></span>Room ${esc(code)} <span class="rb-sub">Show the QR again</span>`
    : `<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><path d="M14 14h3v3M21 14v.01M14 21h7v-4"/></svg>Try it from your phone`;
  host.appendChild(btn);
  const dlg = document.createElement("dialog");
  dlg.className = "room-dlg"; dlg.setAttribute("aria-labelledby", "room-h");
  document.body.appendChild(dlg);
  async function open() {
    const c = roomCode();
    if (!c) { location.href = `/anm?room=${nextCode()}&qr=1`; return; }
    let rows = null, base = "https://gharbhet.in/visit?room=";
    try { const d = await (await fetch("/data/rooms.json")).json(); rows = d.codes[c] || null; base = d.base || base; } catch {}
    const url = base + c, shown = url.replace(/^https:\/\//, "");
    dlg.innerHTML = `<div class="rd-grid">
      <div class="rd-qr">${rows ? qrSVG(rows) : `<p class="rd-noqr">Open this link on a phone</p>`}</div>
      <div class="rd-copy">
        <p class="rd-kicker"><span class="rb-dot" aria-hidden="true"></span>Room ${esc(c)} is live</p>
        <h2 id="room-h">Be the ASHA. Your visit lands on this board.</h2>
        <ol class="rd-steps">
          <li><span><b>Scan</b> with your phone camera</span></li>
          <li><span><b>Tap the mic</b> and speak a visit, or tap an example</span></li>
          <li><span><b>Say "save karo"</b>, then "haan"</span></li>
        </ol>
        <p class="rd-try">Try it with any name: <i>"Kamla ka baby, paanch din ka hai. Wajan ek kilo aath sau gram. Doodh nahi pee raha."</i></p>
        <p class="rd-url">${esc(shown)}</p>
        <div class="rd-actions"><button type="button" class="btn voice" data-r="close">Show the board</button><button type="button" class="btn" data-r="new">Start a fresh room</button><button type="button" class="btn ghost" data-r="leave">Leave room mode</button></div>
      </div></div>`;
    if (!dlg.open) dlg.showModal();
  }
  btn.addEventListener("click", open);
  dlg.addEventListener("click", (e) => {
    const r = e.target.closest("[data-r]")?.dataset.r;
    if (e.target === dlg || r === "close") dlg.close();
    else if (r === "new") location.href = `/anm?room=${nextCode()}&qr=1`;
    else if (r === "leave") location.href = "/anm?room=off";
  });
  if (code && new URLSearchParams(location.search).get("qr") === "1") {
    history.replaceState(null, "", `/anm?room=${code}`);
    open();
  }
}
