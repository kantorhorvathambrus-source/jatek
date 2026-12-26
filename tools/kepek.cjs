// Az összehasonlító képek és a teljesítménymérés. Playwright kell hozzá (böngészővezérlő
// program), a játékhoz nem. Előtte: python3 -m http.server 8000
//   node tools/kepek.cjs docs/kepek/2-uj-fazis        a 6 rögzített nézet képe
//   node tools/kepek.cjs meres [minőség 0..3]         legnagyobb háromszög- és draw call szám az útvonalon
const { chromium } = require('playwright');
const fs = require('fs');
const [,, out, quality = '0'] = process.argv;
const url = process.env.JATEK_URL || 'http://localhost:8000/';

async function shots(browser) {
  fs.mkdirSync(out, { recursive: true });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const one = async (list) => {
    const page = await context.newPage();
    page.on('pageerror', (e) => console.log('HIBA', e.message));
    for (const i of list) {
      await page.goto(`${url}?shot=${i}&debug=1`);
      await page.waitForFunction(() => window.game?.state === 'shot', null, { timeout: 20000 });
      await page.evaluate(() => new Promise((done) => { let n = 0; const f = () => (++n > 6 ? done() : requestAnimationFrame(f)); f(); }));
      await page.screenshot({ path: `${out}/${i}.jpg`, type: 'jpeg', quality: 86 });
      console.log(i, await page.evaluate(() => { const r = window.game.renderer.info.render; return `${r.calls} draw call, ${r.triangles} háromszög`; }));
    }
  };
  await Promise.all([one([1, 2, 3]), one([4, 5, 6])]);
}

async function measure(browser) {
  const part = async (k) => {
    const page = await (await browser.newContext({ viewport: { width: 98, height: 211 }, hasTouch: true, isMobile: true })).newPage();
    await page.goto(`${url}?debug=1&quality=${quality}`);
    await page.tap('.world');
    await page.waitForFunction(() => window.game.state === 'playing', null, { timeout: 20000 });
    return page.evaluate(async (k) => {
      const L = await import(new URL('js/worlds/tepui/layout.js', location.href).href);
      const { player, follow, physics, renderer } = window.game, points = [], result = [];
      for (let i = 1; i < L.ROUTE.length; i++) {
        const [ax, az] = L.ROUTE[i - 1], [bx, bz] = L.ROUTE[i], len = Math.hypot(bx - ax, bz - az);
        for (let d = 0; d < len; d += 12) points.push([ax + (bx - ax) * d / len, az + (bz - az) * d / len, Math.atan2(ax - bx, az - bz)]);
      }
      let y = 2;
      for (const [x, z, yaw] of points.filter((_, i) => i % 3 === k)) for (const turn of [0, 0.6, -0.6]) {
        const ledge = L.LEDGES.find((l) => Math.hypot(x - l.x, z - l.z) < l.len * 0.7);
        const h = ledge ? (ledge.y0 + ledge.y1) / 2 : physics.heightAt(x, z);
        if (h > -99) y = h;
        player.spawn({ x, y, z, yaw: yaw + turn });
        player.render(1, 0);
        follow.snap(player.view);
        await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
        result.push([renderer.info.render.triangles, renderer.info.render.calls]);
      }
      return result;
    }, k);
  };
  const all = (await Promise.all([0, 1, 2].map(part))).flat();
  console.log(`minőség ${quality}, ${all.length} nézet: legfeljebb ${Math.max(...all.map((r) => r[0]))} háromszög, ${Math.max(...all.map((r) => r[1]))} draw call`);
}

(async () => {
  if (!out) throw new Error('Add meg a célmappát, vagy azt, hogy: meres');
  const browser = await chromium.launch();
  await (out === 'meres' ? measure(browser) : shots(browser));
  await browser.close();
})();
