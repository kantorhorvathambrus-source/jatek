import { CONFIG } from './config.js';

// Gesztusok állapotai:
//   wait  - az ujj lent van, még nem dőlt el, mi lesz
//   swipe - fordulás; ebből már nem lehet ugrás vagy repülés
//   jump  - 120 ms után ugrott; mozdulatlanul tartva repülésbe vált
//   fly   - repülés; húzással közben fordulni is lehet
//   spent - a gesztus elhasználódott (ugrás után elmozdult)
export class Input {
  constructor(element) {
    this.element = element;
    this.enabled = false;
    this.gesture = null;
    this.actions = [];
    this.last = { type: '–', ms: 0, px: 0 };
    this.keys = new Map(); // lenyomott fordulásgomb -> következő ismétlés ideje

    const opts = { passive: false };
    element.addEventListener('pointerdown', (e) => this.#down(e), opts);
    element.addEventListener('pointermove', (e) => this.#move(e), opts);
    element.addEventListener('pointerup', (e) => this.#up(e), opts);
    element.addEventListener('pointercancel', (e) => this.#cancel(e), opts);
    element.addEventListener('lostpointercapture', (e) => this.#cancel(e), opts);

    // A böngésző saját gesztusainak tiltása a játéktéren.
    for (const type of ['touchstart', 'touchmove', 'touchend', 'wheel', 'dblclick', 'selectstart', 'dragstart']) {
      element.addEventListener(type, (e) => { if (e.cancelable) e.preventDefault(); }, opts);
    }
    document.addEventListener('contextmenu', (e) => e.preventDefault());
    for (const type of ['gesturestart', 'gesturechange']) { // iOS Safari: két ujjas zoom
      document.addEventListener(type, (e) => e.preventDefault(), opts);
    }

    window.addEventListener('keydown', (e) => this.#keyDown(e));
    window.addEventListener('keyup', (e) => this.#keyUp(e));
    window.addEventListener('blur', () => this.reset());
  }

  // A fizika minden lépés előtt elviszi az összegyűlt műveleteket.
  take() {
    if (!this.actions.length) return this.actions;
    const out = this.actions;
    this.actions = [];
    return out;
  }

  // Képkockánként hívandó: itt telik az ugrás és a repülés ideje.
  update(now = performance.now()) {
    if (this.gesture) this.#advance(now);
    for (const [code, next] of this.keys) {
      if (now >= next) {
        this.#turn(code === 'left' ? -1 : 1);
        this.keys.set(code, now + CONFIG.input.keyTurnRepeatMs);
      }
    }
  }

  reset() {
    if (this.gesture) this.#finish(performance.now());
    this.keys.clear();
    this.keyFly = false;
    this.actions = [];
    this.actions.push({ type: 'flyEnd' });
  }

  #push(type, value) { this.actions.push({ type, value }); }
  #turn(steps) { this.#push('turn', steps); }

  #time(e) {
    const now = performance.now();
    return Math.abs(now - e.timeStamp) < 5000 ? e.timeStamp : now;
  }

  #down(e) {
    e.preventDefault();
    if (!this.enabled || this.gesture || (e.pointerType === 'mouse' && e.button !== 0)) return;
    this.gesture = {
      id: e.pointerId, state: 'wait', start: this.#time(e),
      x: e.clientX, y: e.clientY, anchor: e.clientX, turns: 0, moved: 0,
    };
    try { this.element.setPointerCapture(e.pointerId); } catch { /* nem kritikus */ }
    this.#report(this.gesture.start);
  }

  // Az eltelt idő alapján lépteti a mozdulatlan érintést.
  #advance(now) {
    const g = this.gesture;
    const held = now - g.start;
    if (g.state === 'wait' && held >= CONFIG.input.jumpHoldMs) {
      g.state = 'jump';
      this.#push('jump');
    }
    if (g.state === 'jump' && held >= CONFIG.input.flyHoldMs) {
      g.state = 'fly';
      g.anchor = g.lastX ?? g.x;
      this.#push('flyStart');
    }
    this.#report(now);
  }

  #move(e) {
    const g = this.gesture;
    if (!g || e.pointerId !== g.id) return;
    e.preventDefault();
    const now = this.#time(e);
    this.#advance(now); // előbb az idő, hogy akadozó képkockánál is jó legyen a sorrend
    g.lastX = e.clientX;
    g.moved = Math.max(g.moved, Math.hypot(e.clientX - g.x, e.clientY - g.y));

    if (g.moved > CONFIG.input.moveTolerancePx) {
      if (g.state === 'wait') g.state = 'swipe';
      else if (g.state === 'jump') g.state = 'spent';
    }
    if (g.state === 'swipe' || g.state === 'fly') {
      const { swipeFirstPx, swipeStepPx } = CONFIG.input;
      for (;;) {
        const need = g.state === 'swipe' && g.turns === 0 ? swipeFirstPx : swipeStepPx;
        const dx = e.clientX - g.anchor;
        if (Math.abs(dx) < need) break;
        const dir = Math.sign(dx);
        g.anchor += dir * need;
        g.turns++;
        g.net = (g.net ?? 0) + dir;
        this.#turn(dir);
      }
    }
    this.#report(now);
  }

  #up(e) {
    const g = this.gesture;
    if (!g || e.pointerId !== g.id) return;
    e.preventDefault();
    this.#move(e);
    if (g.state === 'wait') {
      g.state = 'tap';
      this.#push('jump');
    }
    this.#finish(this.#time(e));
  }

  #cancel(e) {
    if (this.gesture && e.pointerId === this.gesture.id) this.#finish(performance.now(), true);
  }

  #finish(now, cancelled = false) {
    const g = this.gesture;
    if (g.state === 'fly') this.#push('flyEnd');
    this.#report(now, cancelled ? ' (megszakítva)' : '');
    this.gesture = null;
  }

  #report(now, suffix = '') {
    const g = this.gesture;
    const net = g.net ?? 0;
    const turns = net ? ` ${net > 0 ? 'jobbra' : 'balra'} ${Math.abs(net) * CONFIG.input.turnStepDeg}°` : '';
    const names = {
      wait: 'érintés', tap: 'tap → ugrás', swipe: 'swipe' + turns,
      jump: 'tartás → ugrás', spent: 'tartás → ugrás, majd elmozdult',
      fly: 'long press → repülés' + turns,
    };
    this.last = { type: names[g.state] + suffix, ms: Math.round(now - g.start), px: Math.round(g.moved) };
  }

  #keyDown(e) {
    if (!this.enabled) return;
    const action = KEYS[e.code];
    if (!action) return;
    e.preventDefault();
    if (e.repeat) return;
    if (action === 'jump') this.#push('jump');
    else if (action === 'fly') { this.keyFly = true; this.#push('flyStart'); }
    else {
      this.#turn(action === 'left' ? -1 : 1);
      this.keys.set(action, performance.now() + CONFIG.input.keyTurnRepeatMs * 2);
    }
  }

  #keyUp(e) {
    const action = KEYS[e.code];
    if (action === 'fly' && this.keyFly) { this.keyFly = false; this.#push('flyEnd'); }
    else if (action) this.keys.delete(action);
  }
}

const KEYS = {
  KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  Space: 'jump', ShiftLeft: 'fly', ShiftRight: 'fly',
};
