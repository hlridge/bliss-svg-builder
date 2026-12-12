import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { chromium, firefox, webkit } from 'playwright';
import { BlissSVGBuilder } from '../../src/lib/bliss-svg-builder.js';
import {
  SCALE, TOLERANCE, startSourceServer, originOf, inkColumnsOf, inkEdgesOf, inkBoxOf, pictureBuiltIn,
} from '../utils/browser-pictures.js';

/**
 * Pins, in real browsers, what a build does with a text the built-in letter
 * shapes cannot draw: the device's own font draws it, and it stands where
 * the layout says it does. Run by `pnpm run test:browser`, in Chromium,
 * Firefox and WebKit as Playwright ships them.
 *
 * Covers:
 * - An inline text between two symbols: one text element, its first letter's
 *   box the character gap (2) after the symbol before it and its last
 *   letter's box the character gap before the symbol after it. Read from a
 *   screenshot, its ink lies in the room the font gives the run: the boxes
 *   and the cut at each end.
 * - A caption: its ink is centred under its symbol, within 0.05.
 * - Style rules of the page that name text elements or reach them move no
 *   edge of a device text, inline or caption, by 0.05.
 * - A run of X letters with a letter that has no shape is drawn as the inline
 *   text of the same letters.
 * - A text the built-in letters draw is the same picture as in Node, byte
 *   for byte, and so is every picture built in a worker (no document: boxes
 *   and the warning).
 * - The picture is as high in the browser as in Node for the same input.
 * - A font that arrives after a text was measured: the next picture built
 *   measures the text again.
 *
 * Does NOT cover:
 * - Where each letter of such a text stands, a letter as a part and
 *   `letter-space`, see `BlissSVGBuilder.font-run-letters.browser.test.js`.
 * - The measuring step by step on a fake canvas, see
 *   `tests/bliss-text-measure.test.js`.
 * - What the build does with a measured run, see
 *   `tests/BlissSVGBuilder.device-text.test.js`.
 * - A document with no text layout (jsdom), see
 *   `tests/BlissSVGBuilder.device-text-jsdom.test.js`.
 * - Safari itself: WebKit as Playwright builds it is not Safari.
 */

const CHARACTER_GAP = 2;
// What every letter's box is cut by at each end of the room its font gives it.
const CUT = 136 / 356;
// How far a font may draw past the room it gives a run (measured: 0.10, a
// Devanagari text, at either end).
const OVERHANG = 0.2;

// Texts no built-in letter shape draws whole, so the device's font does.
const DEVICE_TEXTS = ['Việt Nam', 'Γεια σου', '日本語', 'مرحبا', 'שלום', 'नमस्ते'];
// Texts the built-in letters draw: no browser is asked.
const BUILT_IN_TEXTS = ['Karl', 'fjord', 'Töff', 'my name is'];

// Style rules an ordinary page may carry that name text elements or reach
// them. None of them may move a text the device draws.
const PAGE_RULES = [
  'svg text { alignment-baseline: middle }',
  'text { alignment-baseline: hanging }',
  'text { baseline-shift: 30% }',
  'text { letter-spacing: 1px; word-spacing: 4px }',
  'svg text { font-size: 20px; font-weight: bold; font-style: italic; text-transform: uppercase }',
  '* { font-family: serif }',
  'svg { direction: rtl } text { text-anchor: middle; dominant-baseline: hanging }',
  'body { font-kerning: none; font-variant: small-caps }',
];

const nodeBuild = (input) => {
  const builder = new BlissSVGBuilder(input);
  return { svg: builder.svgCode, warnings: builder.warnings, viewBox: builder.svgCode.match(/viewBox="([^"]*)"/)[1].split(' ').map(Number) };
};
const drawnOf = (svg) => svg.match(/<(path|text)[^>]*>[^<]*/g);

describe.each([
  ['Chromium', chromium],
  ['Firefox', firefox],
  ['WebKit', webkit],
])('BlissSVGBuilder device text in %s', (_, engine) => {
  let server;
  let browser;
  let page;

  beforeAll(async () => {
    server = await startSourceServer();
    browser = await engine.launch();
    const context = await browser.newContext({ deviceScaleFactor: 1 });
    page = await context.newPage();
    await page.goto(`${originOf(server)}/page.html`);
    await page.waitForFunction(() => typeof window.BlissSVGBuilder === 'function');
  });

  afterAll(async () => {
    await browser?.close();
    await new Promise((resolve) => { server.close(resolve); });
  });

  const builtInPage = (input) => pictureBuiltIn(page, input);

  const builtInWorker = (input) => page.evaluate((code) => new Promise((resolve, reject) => {
    const worker = new Worker('/worker.js', { type: 'module' });
    worker.onmessage = ({ data }) => { worker.terminate(); resolve(data); };
    worker.onerror = (event) => { worker.terminate(); reject(new Error(event.message ?? 'the worker failed')); };
    worker.postMessage(code);
  }), input);

  describe('when the device draws an inline text between two symbols', () => {
    it.each(DEVICE_TEXTS)('stands the boxes of %s the character gap from each symbol, its ink in the room the font gives the run', async (text) => {
      const built = await builtInPage(`B313/!${text}!/B313`);
      expect(built.warnings).toEqual([]);
      expect(built.svg.split('<text')).toHaveLength(2);
      expect(built.svg).not.toContain('h2v4h-2z');

      const before = built.characters[0];
      const after = built.characters.at(-1);
      // from left to right, whichever way the text is written
      const letters = built.characters.slice(1, -1).sort((a, b) => a.x - b.x);
      const boxLeft = letters[0].x;
      const boxRight = letters.at(-1).x + letters.at(-1).width;
      expect(boxLeft - (before.x + before.width)).toBeCloseTo(CHARACTER_GAP, 6);
      expect(after.x - boxRight).toBeCloseTo(CHARACTER_GAP, 6);

      const lineHalf = 0.25;
      const columns = await inkColumnsOf(built.png, 0, Infinity);
      const edges = inkEdgesOf(
        columns,
        built.pixelOf(before.x + before.width + lineHalf) + 3,
        built.pixelOf(after.x - lineHalf) - 3,
      );
      expect(edges, 'no ink between the two symbols').not.toBeNull();
      const [inkLeft, inkRight] = edges.map(built.unitOf);
      expect(inkLeft).toBeGreaterThan(boxLeft - CUT - OVERHANG);
      expect(inkRight).toBeLessThan(boxRight + CUT + OVERHANG);
      // the ink reaches into the leftmost box and into the rightmost: no end
      // of the run is left empty
      expect(inkLeft).toBeLessThan(letters[0].x + letters[0].width);
      expect(inkRight).toBeGreaterThan(letters.at(-1).x);
    });


    it.each(DEVICE_TEXTS)('builds %s as high as Node does', async (text) => {
      const here = await builtInPage(`B313/!${text}!/B313`);
      const there = nodeBuild(`B313/!${text}!/B313`);
      expect([here.viewBox[1], here.viewBox[3]]).toEqual([there.viewBox[1], there.viewBox[3]]);
    });
  });

  describe('when the device draws a caption', () => {
    it.each(DEVICE_TEXTS)('centres the ink of %s under its symbol', async (text) => {
      const built = await builtInPage(`B313{${text}}`);
      expect(built.warnings).toEqual([]);
      expect(built.svg.split('<text')).toHaveLength(2);

      // the symbol ends at the baseline (16) with half its line under it
      const split = built.rowOf(16.6);
      const symbol = inkEdgesOf(await inkColumnsOf(built.png, 0, split), 0, Infinity);
      const caption = inkEdgesOf(await inkColumnsOf(built.png, split, Infinity), 0, Infinity);
      expect(caption, 'no ink under the symbol').not.toBeNull();
      const centreOf = ([left, right]) => built.unitOf((left + right) / 2);
      expect(Math.abs(centreOf(caption) - centreOf(symbol))).toBeLessThan(TOLERANCE);
    });

    it.each(DEVICE_TEXTS)('builds %s as high as Node does', async (text) => {
      const here = await builtInPage(`B313{${text}}`);
      const there = nodeBuild(`B313{${text}}`);
      expect([here.viewBox[1], here.viewBox[3]]).toEqual([there.viewBox[1], there.viewBox[3]]);
    });
  });

  describe('when the page has style rules that reach text elements', () => {
    // Builds and shows the input while the page carries the rule.
    const builtUnderRule = async (rule, input) => {
      await page.evaluate((css) => {
        const style = document.createElement('style');
        style.id = 'page-rule';
        style.textContent = css;
        document.head.append(style);
      }, rule);
      try {
        return await builtInPage(input);
      } finally {
        await page.evaluate(() => document.getElementById('page-rule')?.remove());
      }
    };
    // Where the text of the picture is: between the two symbols, or under one.
    const textWindows = {
      'B313/!Γεια σου!/B313': (built) => {
        const [before, , after] = built.characters;
        return { left: built.pixelOf(before.x + before.width + 0.25) + 3, right: built.pixelOf(after.x - 0.25) - 3 };
      },
      'B313{مرحبا}': (built) => ({ top: built.rowOf(16.6) }),
    };

    it.each(PAGE_RULES.flatMap((rule) => Object.keys(textWindows).map((input) => [input, rule])))('draws the text of %s where it stood, under the rule %s', async (input, rule) => {
      const plain = await builtInPage(input);
      const ruled = await builtUnderRule(rule, input);
      expect(ruled.svg).toBe(plain.svg);

      const before = await inkBoxOf(plain.png, textWindows[input](plain));
      const after = await inkBoxOf(ruled.png, textWindows[input](ruled));
      expect(before, 'no ink where the text should be').not.toBeNull();
      expect(after, 'no ink where the text stood').not.toBeNull();
      for (const edge of ['left', 'right', 'top', 'bottom']) {
        expect(Math.abs(after[edge] - before[edge]) / SCALE, `the ${edge} edge of the text moved`).toBeLessThan(TOLERANCE);
      }
    });
  });

  describe('when a run of X letters holds a letter with no shape', () => {
    it.each([
      ['B313/XΓεια/B313', 'B313/!Γεια!/B313'],
      ['B313/Xhαllo/B313', 'B313/!hαllo!/B313'],
    ])('draws %s as %s is drawn', async (run, text) => {
      const asRun = await builtInPage(run);
      const asText = await builtInPage(text);
      expect(asRun.warnings).toEqual([]);
      expect(asRun.svg).toContain('<text');
      expect(drawnOf(asRun.svg)).toEqual(drawnOf(asText.svg));
      expect(asRun.viewBox).toEqual(asText.viewBox);
    });
  });

  describe('when the built-in letters draw the text', () => {
    it.each(BUILT_IN_TEXTS.flatMap((text) => [`B313/!${text}!/B313`, `B313{${text}}`]))('builds %s as Node does, byte for byte', async (input) => {
      const here = await builtInPage(input);
      const there = nodeBuild(input);
      expect(here.svg).toBe(there.svg);
      expect(here.warnings).toEqual(there.warnings);
    });
  });

  describe('when the picture is built in a worker', () => {
    it.each(['B313/!Γεια σου!/B313', 'B313{Γεια σου}', 'B313/XΓεια/B313', 'B313/!Karl!'])('builds %s as Node does: boxes and the warning, no text element', async (input) => {
      const here = await builtInWorker(input);
      const there = nodeBuild(input);
      expect(here.svg).toBe(there.svg);
      expect(here.warnings).toEqual(there.warnings);
      expect(here.svg).not.toContain('<text');
    });
  });

  // Last in the file: the page keeps the font it is given here.
  describe('when the page gets a font after a text was measured', () => {
    it('measures the text again for the next picture', async () => {
      const reads = await page.evaluate(async () => {
        let count = 0;
        const read = CanvasRenderingContext2D.prototype.getImageData;
        CanvasRenderingContext2D.prototype.getImageData = function counted(...args) {
          count += 1;
          return read.apply(this, args);
        };
        try {
          const readsOfOneBuild = () => {
            const before = count;
            const { svgCode } = new window.BlissSVGBuilder('B313/!Γεια χαρά!/B313');
            return svgCode.includes('<text') ? count - before : -1;
          };
          const first = readsOfOneBuild();
          const remembered = readsOfOneBuild();
          const face = new FontFace('Liberation Sans', 'url(/arriving.ttf)');
          document.fonts.add(face);
          await face.load();
          await document.fonts.ready;
          return { first, remembered, afterTheFont: readsOfOneBuild(), again: readsOfOneBuild() };
        } finally {
          CanvasRenderingContext2D.prototype.getImageData = read;
        }
      });
      expect(reads.first).toBeGreaterThan(0);
      expect(reads.remembered).toBe(0);
      expect(reads.afterTheFont).toBeGreaterThan(0);
      expect(reads.again).toBe(0);
    });
  });
});
