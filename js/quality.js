import { CONFIG } from './config.js';

// Automatikus minőség: ha az fps tartósan alacsony, egy szinttel lejjebb lép.
// Visszafelé nem lép, hogy a kép ne váltakozzon ide-oda.
export class Quality {
  constructor(forced, apply) {
    this.level = forced ?? 0;
    this.auto = forced === null;
    this.apply = apply;
    this.reset();
  }

  get settings() { return CONFIG.quality.levels[this.level]; }

  // Pályakezdéskor és szünet után: a betöltés akadása ne számítson bele.
  reset() { this.time = -CONFIG.quality.warmup; this.frames = 0; }

  frame(dt) {
    if (!this.auto || this.level >= CONFIG.quality.levels.length - 1) return;
    this.time += dt;
    if (this.time < 0) return;
    this.frames++;
    if (this.time < CONFIG.quality.window) return;
    const fps = this.frames / this.time;
    this.reset();
    if (fps < CONFIG.quality.minFps) { this.level++; this.apply(this.settings); }
  }
}
