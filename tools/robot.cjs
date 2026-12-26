// Robot, amely végigjátssza a pályákat: megmutatja, hogy minden szakasz teljesíthető-e.
// Playwright kell hozzá (böngészővezérlő program). Előtte: python3 -m http.server 8000
//   node tools/robot.cjs lofoten            végig, majd minden checkpointtól indulva
//   node tools/robot.cjs lofoten -1         csak a rajttól; 0..3: csak az adott checkpointtól
//   node tools/robot.cjs lofoten -1 ures    tárgyak nélkül, vagyis végig csak a 40% energiával
//   node tools/robot.cjs lofoten rovid      a rejtett rövidítésen át (ahol a layout.js megadja)
const { chromium } = require('playwright');
const [,, id = 'tepui', from = 'mind', extra] = process.argv;
const url = process.env.JATEK_URL || 'http://localhost:8000/';

async function play(browser, cp, empty, short) {
  const page = await (await browser.newContext({ viewport: { width: 98, height: 211 }, hasTouch: true, isMobile: true })).newPage();
  page.on('pageerror', (e) => console.log('HIBA', e.message));
  await page.goto(`${url}?world=${id}&debug=1&quality=3`);
  await page.tap('.world');
  await page.waitForFunction(() => window.game.state === 'playing', null, { timeout: 40000 });
  const result = await page.evaluate(async ([id, cp, empty, short]) => {
    const L = await import(new URL(`js/worlds/${id}/layout.js`, location.href).href);
    const G = window.game, P = G.player, W = G.world, ph = G.physics, log = [];
    document.getElementById('btn-pause').click(); document.getElementById('btn-resume').click();
    W.reset();
    if (cp >= 0) { W.next = cp + 1; W.spawn = W.checkpoints[cp]; }
    if (empty) W.saved.taken = new Set(W.pickups.map((_, i) => i));
    W.respawn(P);
    const check = W.check.bind(W);
    W.check = (pl) => { const e = check(pl); for (const x of e) if (x !== 'pickup') log.push(`${x} ${G.time.toFixed(1)}s ${Math.round(pl.energy * 100)}%`); return e; };
    const R = short ? L.SHORTCUT_ROUTE : L.ROUTE, b = P.body, seen = [];
    const at = (d) => ph.supportAt(b.x - Math.sin(P.yaw) * d, b.z - Math.cos(P.yaw) * d, b.y + 1.9).y;
    let wp = 0, best = 1e9, jumped = -9, fly = 0, low = 1, flights = 0;
    R.forEach(([x, z], i) => { const d = Math.hypot(x - b.x, z - b.z); if (d < best) { best = d; wp = i; } });
    for (let n = 0; n < 60 * 150 && G.state === 'playing'; n++) {
      const t = n / 60, acts = G.input.actions;
      while (wp < R.length - 1) { // a következő útpont
        const [ax, az] = R[wp], [bx, bz] = R[wp + 1];
        if (Math.hypot(ax - b.x, az - b.z) < 2.4 || (b.x - ax) * (bx - ax) + (b.z - az) * (bz - az) > 0) wp++; else break;
      }
      let rest = 4.5, i = wp, px = b.x, pz = b.z, tx, tz;
      for (;;) { // az útvonal 4,5 méterrel előrébb lévő pontja felé fordul
        const [x, z] = R[i], d = Math.hypot(x - px, z - pz);
        if (d > rest || i === R.length - 1) { const k = Math.min(1, rest / (d || 1)); tx = px + (x - px) * k; tz = pz + (z - pz) * k; break; }
        rest -= d; px = x; pz = z; i++;
      }
      let turn = Math.atan2(-(tx - b.x), -(tz - b.z)) - P.targetYaw;
      turn = Math.round(-Math.atan2(Math.sin(turn), Math.cos(turn)) / (Math.PI / 12) * 0.95);
      if (turn && n % 6 === 0) acts.push({ type: 'turn', value: turn });
      if (b.grounded && t - jumped > 0.2) {
        const h = at(1), edge = h < b.y - 1.2 || at(0.5) < b.y - 1.2;
        if (edge || h > b.y + 0.4) {
          acts.push({ type: 'jump' });
          jumped = t;
          // Ha ugrással nincs hová érkezni, 0,23 mp múlva repülésbe vált.
          let land = false;
          for (let d = 1.5; d < 5.6; d += 0.3) if (at(d) > b.y - 7) land = true;
          if (edge && !land) fly = t + 0.23;
        }
      }
      if (fly && t >= fly) { acts.push({ type: 'flyStart' }); fly = 0; flights++; }
      if (P.flying) { low = Math.min(low, P.energy); if (at(0) > -99 && at(3) > -99 && t - jumped > 0.8) acts.push({ type: 'flyEnd' }); }
      G.step(1);
      if (n % 60 === 0) seen.push([b.x, b.y, b.z].map(Math.round).join());
    }
    if (G.state !== 'finished') log.push(`MEGÁLLT itt: ${[b.x, b.y, b.z].map((v) => v.toFixed(1))} (${G.state}), előtte: ${seen.slice(-3).join(' | ')}`);
    return { ok: G.state === 'finished', time: G.time.toFixed(1), items: W.taken.size, low: Math.round(low * 100), flights, log };
  }, [id, cp, empty, short]);
  await page.context().close();
  const name = short ? 'rövidítés' : cp < 0 ? 'rajttól' : `${cp + 1}. checkpointtól`;
  console.log(`${result.ok ? 'OK ' : 'HIBA'} ${id} ${name}${empty ? ' tárgyak nélkül' : ''}: ${result.time}s, repülés: ${result.flights}, legkisebb energia: ${result.low}%  [${result.log.join(', ')}]`);
  return result.ok;
}

(async () => {
  const browser = await chromium.launch();
  const runs = from === 'rovid' ? [[-1, false, true]] : from !== 'mind' ? [[Number(from), extra === 'ures', false]]
    : [[-1], [0], [1], [2], [3], [-1, true]];
  const queue = [...runs], results = [];
  await Promise.all([0, 1, 2].map(async () => {
    while (queue.length) { const [cp, empty, short] = queue.shift(); results.push(await play(browser, cp, empty, short).catch((e) => { console.log('HIBA', cp, e.message.split('\n')[0]); return false; })); }
  }));
  await browser.close();
  process.exitCode = results.every(Boolean) ? 0 : 1;
})();
