// Cloud relay link (v0.5.57): the game and the phone companion meet on the relay under a pairing code.
// Served locally (localhost / LAN) the game keeps the local Node server (ws://<host>:8787) unless the
// player switches to the relay; served from anywhere else it uses the relay (VITE_RELAY_URL at build time).
const LS = { mode: 'vv.link', code: 'vv.pairCode', url: 'vv.relayUrl' };
const ENV_RELAY = String(import.meta.env.VITE_RELAY_URL || '').replace(/\/+$/, '');
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const get = (k) => { try { return localStorage.getItem(k) || ''; } catch { return ''; } };
const set = (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch { /* private mode */ } };

export const normalizeCode = (s) => String(s || '').toUpperCase().replace(/[\s-]/g, '');
export const isValidCode = (c) => c.length === 8 && [...c].every((ch) => ALPHABET.includes(ch));
export const formatCode = (c) => (c ? c.slice(0, 4) + '-' + c.slice(4) : '');

export function isLocalOrigin(h = location.hostname) {
  return !h || h === 'localhost' || h === '[::1]' || h.endsWith('.local') ||
    /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h);
}
export const relayUrl = () => (get(LS.url) || ENV_RELAY).replace(/\/+$/, '');
export function linkMode() {
  if (!relayUrl()) return 'local';
  const saved = get(LS.mode);
  if (saved === 'relay' || saved === 'local') return saved;
  return isLocalOrigin() ? 'local' : 'relay';
}
export const pairCode = () => { const c = normalizeCode(get(LS.code)); return isValidCode(c) ? c : ''; };

/** WebSocket URL for the game, or '' when the relay is chosen but no code is set yet. */
export function viewerWsUrl() {
  if (linkMode() === 'local') return `ws://${location.hostname || 'localhost'}:8787`;
  const code = pairCode();
  return code ? relayUrl().replace(/^http/, 'ws') + '/room/' + code + '?role=viewer' : '';
}

async function requestCode() {
  const r = await fetch(relayUrl() + '/pair', { method: 'POST' });
  if (!r.ok) throw new Error('relay answered ' + r.status);
  const { code } = await r.json();
  set(LS.code, code);
  return code;
}
async function checkCode(code) {
  const r = await fetch(relayUrl() + '/room/' + code);
  return r.ok;
}

const STATE_TEXT = {
  off: 'not linked', connecting: 'connecting…', online: 'relay online', error: 'error',
};

/**
 * Small "Phone link" UI: one HUD line + a panel to choose local/relay and the pairing code.
 * `sensors` exposes reconnect(); `getStatus()` returns { state, companions, message }.
 */
export function mountPairingUi(sensors) {
  const src = document.getElementById('source');
  if (!src) return { update() {} };
  const line = document.createElement('div');
  line.innerHTML = 'Link: <strong id="link-status">—</strong> <button id="pair-btn" type="button">Pair phone</button>';
  src.parentElement.after(line);
  const css = document.createElement('style');
  css.textContent = `
#pair-btn{margin:2px 0 2px 4px;padding:2px 8px;border-radius:6px;border:0;background:#46617a;color:#fff;font-weight:600;font-size:12px}
#pair-panel{position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);z-index:60;width:min(420px,92vw);background:#1b2a36;color:#fff;
  border-radius:12px;padding:18px 20px;font:15px/1.4 system-ui,sans-serif;box-shadow:0 10px 40px #0008}
#pair-panel h3{margin:0 0 10px;font-size:19px}
#pair-panel label{display:block;margin:4px 0}
#pair-panel .code{font:700 34px/1.2 ui-monospace,monospace;letter-spacing:3px;text-align:center;background:#0e1820;border-radius:8px;padding:10px;margin:10px 0 4px}
#pair-panel .hint{opacity:.8;font-size:13px;margin:4px 0 10px}
#pair-panel input[type=text]{padding:6px 8px;border-radius:6px;border:0;width:130px;font:600 15px ui-monospace,monospace;text-transform:uppercase}
#pair-panel button{padding:6px 12px;border-radius:6px;border:0;background:#2e86de;color:#fff;font-weight:600;margin:2px 4px 2px 0}
#pair-panel button.sec{background:#46617a}
#pair-panel .st{margin-top:10px;font-size:13px}
#pair-panel .on{color:#2ecc71} #pair-panel .bad{color:#ff7675}`;
  document.head.appendChild(css);

  let panel = null, status = { state: 'off', companions: 0, message: '', ...(sensors.linkStatus ? sensors.linkStatus() : {}) };
  const statusText = () => {
    const m = linkMode();
    if (m === 'local') return status.state === 'online' ? 'PC server' : 'PC server (offline)';
    if (!pairCode()) return 'relay · no code';
    const base = 'relay ' + formatCode(pairCode());
    if (status.state === 'error') return base + ' · ' + (status.message || 'error');
    if (status.state !== 'online') return base + ' · ' + STATE_TEXT[status.state];
    return base + (status.companions ? ' · phone ✓' : ' · waiting for phone');
  };
  function render() {
    document.getElementById('link-status').textContent = statusText();
    if (!panel) return;
    const m = linkMode(), code = pairCode(), rel = relayUrl();
    panel.innerHTML = `<h3>Phone link</h3>
      <label><input type="radio" name="vv-link" value="local" ${m === 'local' ? 'checked' : ''}> Local PC server (ws://${location.hostname || 'localhost'}:8787)</label>
      <label><input type="radio" name="vv-link" value="relay" ${m === 'relay' ? 'checked' : ''} ${rel ? '' : 'disabled'}> Cloud relay${rel ? '' : ' (not configured)'}</label>
      ${m === 'relay' ? `
        <div class="code">${code ? formatCode(code) : '— — — —'}</div>
        <div class="hint">Enter this pairing code in the companion app (Cloud relay), then connect.</div>
        <button type="button" id="pair-new" class="sec">New code</button>
        <input type="text" id="pair-input" maxlength="9" placeholder="XXXX-XXXX"> <button type="button" id="pair-use" class="sec">Use code</button>
        <div class="hint">Relay: ${rel}</div>` : ''}
      <div class="st">Status: <span class="${status.state === 'online' ? 'on' : status.state === 'error' ? 'bad' : ''}">${statusText()}</span></div>
      <div style="text-align:right;margin-top:10px"><button type="button" id="pair-close">Close</button></div>`;
    panel.querySelectorAll('input[name="vv-link"]').forEach((r) => { r.onchange = () => { set(LS.mode, r.value); changed(); }; });
    panel.querySelector('#pair-close').onclick = () => { panel.remove(); panel = null; };
    const nb = panel.querySelector('#pair-new');
    if (nb) nb.onclick = async () => { nb.disabled = true; try { await requestCode(); changed(); } catch (e) { status = { ...status, state: 'error', message: 'relay unreachable' }; render(); } };
    const ub = panel.querySelector('#pair-use');
    if (ub) ub.onclick = async () => {
      const c = normalizeCode(panel.querySelector('#pair-input').value);
      if (!isValidCode(c)) { status = { ...status, state: 'error', message: 'invalid code' }; return render(); }
      try { if (!(await checkCode(c))) { status = { ...status, state: 'error', message: 'unknown code' }; return render(); } }
      catch { status = { ...status, state: 'error', message: 'relay unreachable' }; return render(); }
      set(LS.code, c); changed();
    };
  }
  function changed() { status = { state: 'connecting', companions: 0, message: '' }; sensors.reconnect(); ensureCode(); render(); }
  async function ensureCode() { // first visit in relay mode: get a code automatically
    if (linkMode() !== 'relay' || pairCode()) return;
    try { await requestCode(); sensors.reconnect(); } catch { status = { ...status, state: 'error', message: 'relay unreachable' }; }
    render();
  }
  document.getElementById('pair-btn').onclick = () => {
    if (panel) return;
    panel = document.createElement('div'); panel.id = 'pair-panel'; document.body.appendChild(panel); render();
  };
  ensureCode(); render();
  return { update(s) { status = { ...status, ...s }; render(); } };
}
