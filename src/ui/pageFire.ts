import type * as PixiNS from 'pixi.js';
import type * as Particles from '@pixi/particle-emitter';
import { MODULE_ID } from '../constants';

// Foundry ships Pixi and its particle emitter as globals; importing them would bundle a second copy.
type Pixi = typeof PixiNS & { particles: typeof Particles };
const pixi = (): Pixi => (globalThis as unknown as { PIXI: Pixi }).PIXI;

const FLAMES = Array.from({ length: 29 }, (_, i) => `modules/${MODULE_ID}/assets/icons/pages/flame-${i + 1}.webp`);

export interface PageBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

let dot: PixiNS.Texture | undefined;
function softDot(): PixiNS.Texture {
  if (dot) return dot;
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const glow = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  glow.addColorStop(0, 'rgba(255,255,255,1)');
  glow.addColorStop(0.35, 'rgba(255,255,255,0.6)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, size, size);
  return (dot = pixi().Texture.from(canvas));
}

// The licking flame sprites are optional; the particle fire stands without them.
let flames: Promise<PixiNS.Texture[]> | undefined;
const loadFlames = () =>
  (flames ??= Promise.allSettled(FLAMES.map((url) => pixi().Assets.load<PixiNS.Texture>(url))).then((results) =>
    results.flatMap((r) => (r.status === 'fulfilled' && r.value ? [r.value] : [])),
  ));

const ramp = <T>(...stops: [T, number][]) => ({ list: stops.map(([value, time]) => ({ value, time })) });
const rand = (min: number, max: number) => min + Math.random() * (max - min);

export class PageFire {
  #app: PixiNS.Application;
  #resize: ResizeObserver;
  #emitters = new Set<Particles.Emitter>();
  #timers = new Set<number>();
  #burning = 0;
  #destroyed = false;

  constructor(view: HTMLCanvasElement) {
    // The ticker runs only while a page burns, so an idle counter costs no frames.
    // CSS owns the canvas's display size; autoDensity would pin it in px and stop it tracking the counter.
    this.#app = new (pixi().Application)({
      view,
      backgroundAlpha: 0,
      antialias: true,
      autoStart: false,
      resolution: window.devicePixelRatio || 1,
      width: view.clientWidth || 1,
      height: view.clientHeight || 1,
    });
    this.#app.ticker.add(() => {
      const delta = this.#app.ticker.elapsedMS / 1000;
      for (const emitter of this.#emitters) emitter.update(delta);
    });
    this.#resize = new ResizeObserver(() => {
      this.#app.renderer.resize(view.clientWidth || 1, view.clientHeight || 1);
      if (!this.#burning) this.#app.render();
    });
    this.#resize.observe(view);
    void loadFlames();
  }

  #later(fn: () => void, ms: number): void {
    const id = window.setTimeout(() => {
      this.#timers.delete(id);
      fn();
    }, ms);
    this.#timers.add(id);
  }

  /** Burn the page in this box, measured in the stage's own pixels. Waits for the flame sprites on the first burn. */
  burn(box: PageBox): void {
    void loadFlames().then((tongues) => {
      if (!this.#destroyed) this.#ignite(box, tongues);
    });
  }

  #ignite(box: PageBox, tongues: PixiNS.Texture[]): void {
    const PIXI = pixi();
    const pace = rand(0.85, 1.2);
    const base = { x: box.x + box.width / 2, y: box.y + box.height * rand(0.78, 0.9) };
    const spread = box.width * rand(0.6, 0.85);
    const layer = new PIXI.Container();
    this.#app.stage.addChild(layer);
    const emitters: Particles.Emitter[] = [];
    this.#burning++;
    this.#app.ticker.start();
    const add = (config: Particles.EmitterConfigV3, delay = 0) => {
      const start = () => {
        if (layer.destroyed) return;
        const emitter = new PIXI.particles.Emitter(layer, { ...config, pos: base });
        emitters.push(emitter);
        this.#emitters.add(emitter);
        emitter.emit = true;
      };
      if (delay) this.#later(start, delay * pace);
      else start();
    };

    add({
      lifetime: { min: 0.3 * pace, max: 0.7 * pace },
      frequency: 0.008,
      emitterLifetime: rand(0.6, 0.8) * pace,
      maxParticles: 220,
      addAtBack: false,
      pos: base,
      behaviors: [
        { type: 'alpha', config: { alpha: ramp([0, 0], [0.4, 0.2], [0.55, 0.45], [0, 1]) } },
        { type: 'scale', config: { scale: ramp([0.3, 0], [0.34, 0.45], [0.08, 1]), minMult: 0.55 } },
        { type: 'color', config: { color: ramp(['ffc864', 0], ['ffa030', 0.2], ['ff6a12', 0.55], ['7a1606', 1]) } },
        { type: 'rotationStatic', config: { min: 255, max: 285 } },
        { type: 'moveAcceleration', config: { accel: { x: rand(-20, 20), y: -170 }, minStart: 25, maxStart: 70, rotate: false } },
        { type: 'blendMode', config: { blendMode: 'add' } },
        { type: 'textureSingle', config: { texture: softDot() } },
        { type: 'spawnShape', config: { type: 'rect', data: { x: -spread / 2, y: -4, w: spread, h: 8 } } },
      ],
    });

    if (tongues.length) {
      add(
        {
          lifetime: { min: 0.35 * pace, max: 0.6 * pace },
          frequency: rand(0.05, 0.08),
          emitterLifetime: 0.55 * pace,
          maxParticles: 12,
          addAtBack: false,
          pos: base,
          behaviors: [
            { type: 'alpha', config: { alpha: ramp([0, 0], [0.85, 0.25], [0, 1]) } },
            { type: 'scale', config: { scale: ramp([0.1, 0], [0.2, 0.4], [0.12, 1]), minMult: 0.75 } },
            { type: 'moveAcceleration', config: { accel: { x: 0, y: -90 }, minStart: 0, maxStart: 0, rotate: false } },
            { type: 'blendMode', config: { blendMode: 'add' } },
            { type: 'textureRandom', config: { textures: tongues } },
            { type: 'spawnShape', config: { type: 'rect', data: { x: -spread / 3, y: -box.height * 0.5, w: (spread * 2) / 3, h: 4 } } },
          ],
        },
        60,
      );
    }

    add(
      {
        lifetime: { min: 0.6 * pace, max: 1.4 * pace },
        frequency: 0.012,
        emitterLifetime: 0.55 * pace,
        maxParticles: 120,
        addAtBack: false,
        pos: base,
        behaviors: [
          { type: 'alpha', config: { alpha: ramp([1, 0], [0.9, 0.6], [0, 1]) } },
          { type: 'scale', config: { scale: ramp([0.07, 0], [0.025, 1]), minMult: 0.5 } },
          { type: 'color', config: { color: ramp(['fff1b0', 0], ['ff9a2a', 0.4], ['b32a08', 1]) } },
          { type: 'rotationStatic', config: { min: 205, max: 335 } },
          { type: 'moveAcceleration', config: { accel: { x: rand(-25, 25), y: -35 }, minStart: 50, maxStart: 150, rotate: false } },
          { type: 'blendMode', config: { blendMode: 'add' } },
          { type: 'textureSingle', config: { texture: softDot() } },
          { type: 'spawnShape', config: { type: 'rect', data: { x: -spread / 2, y: -box.height * 0.3, w: spread, h: box.height * 0.3 } } },
        ],
      },
      180,
    );

    add(
      {
        lifetime: { min: 0.9 * pace, max: 1.6 * pace },
        frequency: 0.035,
        emitterLifetime: 0.6 * pace,
        maxParticles: 40,
        addAtBack: true,
        pos: base,
        behaviors: [
          { type: 'alpha', config: { alpha: ramp([0, 0], [0.38, 0.25], [0, 1]) } },
          { type: 'scale', config: { scale: ramp([0.35, 0], [1.1, 1]), minMult: 0.6 } },
          { type: 'color', config: { color: ramp(['4a4248', 0], ['221e24', 1]) } },
          { type: 'rotationStatic', config: { min: 250, max: 290 } },
          { type: 'moveSpeed', config: { speed: ramp([34, 0], [12, 1]), minMult: 0.6 } },
          { type: 'textureSingle', config: { texture: softDot() } },
          { type: 'spawnShape', config: { type: 'rect', data: { x: -spread / 2, y: -box.height * 0.45, w: spread, h: 6 } } },
        ],
      },
      480,
    );

    this.#later(() => {
      for (const emitter of emitters) {
        this.#emitters.delete(emitter);
        emitter.destroy();
      }
      layer.destroy({ children: true });
      if (--this.#burning) return;
      this.#app.ticker.stop();
      this.#app.render();
    }, 3200 * pace);
  }

  destroy(): void {
    this.#destroyed = true;
    this.#timers.forEach((id) => window.clearTimeout(id));
    this.#timers.clear();
    this.#emitters.forEach((emitter) => emitter.destroy());
    this.#emitters.clear();
    this.#resize.disconnect();
    this.#app.destroy(false, { children: true });
  }
}
