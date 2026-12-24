// Phone layout (v0.5.59, tap-to-teleport on the open map v0.5.60): on a smartphone-sized screen, a compact top-left HUD and a minimap
// folded into a small round icon that expands when tapped. Desktop / laptop layout untouched.
//
// Detection: the shorter screen side is at most 500 CSS px (phones in portrait and in landscape),
// or a coarse (touch) pointer with a shorter side up to 600 px and a longer side up to 1000 px
// (large phones in landscape). Re-evaluated on resize, rotation and media-query changes.

const PHONE_SHORT = 500, COARSE_SHORT = 600, COARSE_LONG = 1000;
const coarseMq = typeof matchMedia === 'function' ? matchMedia('(pointer: coarse)') : null;

export function isPhoneScreen() {
  const w = window.innerWidth, h = window.innerHeight;
  const short = Math.min(w, h), long = Math.max(w, h);
  if (short <= PHONE_SHORT) return true;
  return !!(coarseMq && coarseMq.matches && short <= COARSE_SHORT && long <= COARSE_LONG);
}

const CSS = `
/* ---------- phone layout ---------- */
body.is-phone #hud {
  top: max(6px, env(safe-area-inset-top)); left: max(6px, env(safe-area-inset-left));
  padding: 4px 7px 5px; min-width: 0; border-radius: 8px;
  font-size: 11px; line-height: 1.2;
  display: grid; grid-template-columns: auto auto; column-gap: 9px; row-gap: 2px;
  font-variant-numeric: tabular-nums;
}
body.is-phone #hud > div { white-space: nowrap; }
body.is-phone #hud .lab { display: none; }
body.is-phone #hud .sep { display: inline !important; }
body.is-phone #hud .unit { font-size: 9px; opacity: .75; margin-left: 1px; }
body.is-phone #hud strong { font-weight: 700; }
body.is-phone #hud .h-ftp, body.is-phone #hud .h-cad, body.is-phone #hud .h-source,
body.is-phone #hud .h-ble, body.is-phone #hud > div:has(#link-status) { display: none !important; }
body.is-phone #hud .h-speed { grid-column: 1; grid-row: 1; font-size: 12px; }
body.is-phone #hud .h-speed strong { font-size: 17px; }
body.is-phone #hud .h-power { grid-column: 2; grid-row: 1; align-self: end; }
body.is-phone #hud .h-power strong { font-size: 13px; }
body.is-phone #hud .zone { min-width: 0; margin-left: 3px; padding: 0 3px; font-size: 9px; border-radius: 3px; }
body.is-phone #hud .h-hr { grid-column: 1 / span 2; grid-row: 2; }
body.is-phone #hud .h-dist { grid-column: 1; grid-row: 3; }
body.is-phone #hud .h-time { grid-column: 2; grid-row: 3; }
body.is-phone #hud .h-grade { grid-column: 1 / span 2; grid-row: 4; }
body.is-phone #hud .h-draft { grid-column: 1 / span 2; grid-row: 5; height: 14px; display: flex; align-items: center; }
body.is-phone #hud #draft-ind { margin-left: 0 !important; padding: 0 4px !important; font-size: 9px; line-height: 13px; border-radius: 3px !important; white-space: nowrap; font-variant-numeric: tabular-nums; }
body.is-phone #hint { display: none; }

/* workout panel: compact, under the map icon */
body.is-phone #workout-hud {
  top: 52px !important; right: max(6px, env(safe-area-inset-right)) !important;
  min-width: 0 !important; max-width: 46vw; padding: 5px 7px !important; font-size: 10px !important;
}
body.is-phone #workout-hud #workout-name { font-size: 11px !important; margin-bottom: 2px !important; }
body.is-phone #workout-hud #workout-legend, body.is-phone #workout-hud #workout-profile { display: none; }

/* coaching message: smaller */
body.is-phone #coaching-message { font-size: 13px; padding: 6px 10px; border-radius: 10px; }

/* minimap icon + expanded overlay */
#map-toggle {
  display: none; position: fixed; z-index: 6;
  top: max(6px, env(safe-area-inset-top)); right: max(6px, env(safe-area-inset-right));
  width: 40px; height: 40px; border-radius: 50%; padding: 0;
  border: 2px solid rgba(255,255,255,.6); background: rgba(10,14,28,.72);
  align-items: center; justify-content: center; touch-action: manipulation; -webkit-tap-highlight-color: transparent;
}
body.is-phone #map-toggle.show { display: flex; }
body.is-phone.map-open #map-toggle.show { z-index: 32; } /* above the backdrop, so the icon can close the open map */
#map-toggle:active { transform: scale(.94); }
#map-toggle svg { width: 22px; height: 22px; display: block; }
body.is-phone canvas.minimap { display: none !important; }
body.is-phone.map-open canvas.minimap {
  display: block !important; z-index: 30 !important;
  top: 50% !important; left: 50% !important; right: auto !important;
  transform: translate(-50%, -50%);
  box-shadow: 0 8px 30px rgba(0,0,0,.6); border: 2px solid rgba(255,255,255,.35); box-sizing: border-box;
}
body.is-phone.map-open canvas.minimap.workout-hidden { display: none !important; }
#map-backdrop { display: none; position: fixed; inset: 0; z-index: 29; background: rgba(5,8,16,.45); }
body.is-phone.map-open #map-backdrop { display: block; }
#map-close {
  display: none; position: fixed; z-index: 31; width: 32px; height: 32px; border-radius: 50%;
  border: 2px solid rgba(255,255,255,.7); background: rgba(10,14,28,.9); color: #fff;
  font: 700 20px/1 system-ui, sans-serif; padding: 0 0 2px; align-items: center; justify-content: center;
  touch-action: manipulation;
}
body.is-phone.map-open #map-close { display: flex; }
`;

const ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-6.5-6.1-6.5-11a6.5 6.5 0 0 1 13 0c0 4.9-6.5 11-6.5 11z" fill="none" stroke="#ffe08a" stroke-width="2"/><circle cx="12" cy="10" r="2.4" fill="#ff7a1a" stroke="#fff" stroke-width="1"/></svg>';
const CLOSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/></svg>';

let canvas = null, phone = false, open = false;
let btn = null, closeBtn = null, backdrop = null;

function workoutHidden() { return !!canvas && canvas.classList.contains('workout-hidden'); }

function expandedSize() {
  const w = window.innerWidth, h = window.innerHeight;
  return Math.round(Math.max(160, Math.min(320, Math.min(w, h) * 0.78, w - 32)));
}

function placeClose() {
  if (!canvas || !closeBtn) return;
  const r = canvas.getBoundingClientRect();
  closeBtn.style.left = Math.round(Math.min(r.right - 16, window.innerWidth - 34)) + 'px';
  closeBtn.style.top = Math.round(Math.max(r.top - 16, 2)) + 'px';
}

function setOpen(v) {
  open = !!v && phone && !!canvas && !workoutHidden();
  document.body.classList.toggle('map-open', open);
  if (canvas) {
    canvas.classList.toggle('map-collapsed', phone && !open);
    if (open) {
      const s = expandedSize();
      canvas.style.width = s + 'px'; canvas.style.height = s + 'px';
    } else {
      canvas.style.width = ''; canvas.style.height = '';
    }
  }
  if (btn) {
    btn.setAttribute('aria-expanded', String(open));
    btn.innerHTML = open ? CLOSE : ICON;
    btn.setAttribute('aria-label', open ? 'Close map' : 'Show map');
  }
  if (open) requestAnimationFrame(placeClose);
}

function apply() {
  const p = isPhoneScreen();
  if (p !== phone) {
    phone = p;
    document.body.classList.toggle('is-phone', phone);
    if (!phone && canvas) {
      canvas.style.width = ''; canvas.style.height = '';
      canvas.classList.remove('map-collapsed');
    }
  }
  setOpen(phone ? open : false);
  if (btn) btn.classList.toggle('show', phone && !!canvas && !workoutHidden());
}

function build() {
  if (btn) return;
  const style = document.createElement('style'); style.id = 'mobile-hud-css'; style.textContent = CSS;
  document.head.appendChild(style);
  btn = document.createElement('button');
  btn.id = 'map-toggle'; btn.type = 'button'; btn.innerHTML = ICON;
  btn.setAttribute('aria-label', 'Show map'); btn.setAttribute('aria-expanded', 'false');
  btn.addEventListener('click', (e) => { e.stopPropagation(); setOpen(!open); });
  closeBtn = document.createElement('button');
  closeBtn.id = 'map-close'; closeBtn.type = 'button'; closeBtn.textContent = '\u00d7'; closeBtn.setAttribute('aria-label', 'Close map');
  closeBtn.addEventListener('click', (e) => { e.stopPropagation(); setOpen(false); });
  backdrop = document.createElement('div'); backdrop.id = 'map-backdrop';
  backdrop.addEventListener('click', () => setOpen(false));
  document.body.append(btn, closeBtn, backdrop);
  if (canvas) canvas.addEventListener('click', onMapTap);

  // drafting badge: the game shows/hides #draft-ind inline; mirror it as a class to tidy the compact HUD
  const draft = document.getElementById('draft-ind'), hud = document.getElementById('hud');
  if (draft && hud) {
    const sync = () => hud.classList.toggle('drafting', draft.dataset.active === '1' || draft.style.display !== 'none');
    new MutationObserver(sync).observe(draft, { attributes: true, attributeFilter: ['style', 'data-active'] });
    sync();
  }
  let t = 0;
  const later = () => { clearTimeout(t); t = setTimeout(apply, 80); };
  window.addEventListener('resize', later);
  window.addEventListener('orientationchange', later);
  if (coarseMq && coarseMq.addEventListener) coarseMq.addEventListener('change', later);
  apply();
}

// v0.5.60: a tap on the open phone map teleports like on desktop (minimap.js click handler, bubble
// phase), then the map folds back into its icon. Bubble phase: runs after the teleport handler.
function onMapTap() { if (phone && open) setTimeout(() => setOpen(false), 0); }

// Called by main.js once the minimap canvas exists.
export function registerMinimap(cv) {
  const had = !!canvas;
  canvas = cv;
  if (cv) cv.classList.add('minimap');
  build();
  if (cv && !had) cv.addEventListener('click', onMapTap);
  if (cv && phone) cv.classList.add('map-collapsed');
  apply();
}

// True while the phone layout shows the map as an icon: main.js then skips redrawing the minimap.
export function phoneMapCollapsed() { return phone && !open; }

export function phoneMapOpened() { return phone && open; }

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build);
else build();
