import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, firefox, webkit } from 'playwright';
import { loadImage, createCanvas } from 'canvas';
import { BlissSVGBuilder } from '../../src/lib/bliss-svg-builder.js';

/**
 * Pins, in real browsers, what a build does with a text the built-in letter
 * shapes cannot draw: the device's own font draws it, and its ink stands
 * where the layout says it does. Run by `pnpm run test:browser`, in Chromium,
 * Firefox and WebKit as Playwright ships them.
 *
 * Covers:
 * - An inline text between two symbols: read from a screenshot, its ink
 *   starts the character gap (2) after the symbol before it and ends the
 *   character gap before the symbol after it, within 0.05.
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
 * - The measuring step by step on a fake canvas, see
 *   `tests/bliss-text-measure.test.js`.
 * - What the build does with a measured run, see
 *   `tests/BlissSVGBuilder.device-text.test.js`.
 * - A document with no text layout (jsdom), see
 *   `tests/BlissSVGBuilder.device-text-jsdom.test.js`.
 * - Safari itself: WebKit as Playwright builds it is not Safari.
 */

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
// Screen pixels to one unit of the picture, and how far the ink read from a
// screenshot may stand from where the layout says it is.
const SCALE = 60;
const TOLERANCE = 0.05;
const CHARACTER_GAP = 2;
// Under this share of a pixel a column counts as empty.
const NOISE = 0.1;

// Texts no built-in letter shape draws whole, so the device's font does.
const DEVICE_TEXTS = ['Việt Nam', 'Γεια σου', '日本語', 'مرحبا', 'שלום', 'नमस्ते'];
// Texts the built-in letters draw: no browser is asked.
const BUILT_IN_TEXTS = ['Karl', 'fjord', 'Töff', 'my name is'];

const PAGE = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"></head>
<body style="margin:0;background:#ffffff">
<div id="out"></div>
<script type="module">
import { BlissSVGBuilder } from '/src/index.js';
window.BlissSVGBuilder = BlissSVGBuilder;
</script>
</body>
</html>`;

const WORKER = `import { BlissSVGBuilder } from '/src/index.js';
self.onmessage = ({ data }) => {
  const builder = new BlissSVGBuilder(data);
  self.postMessage({ svg: builder.svgCode, warnings: builder.warnings });
};`;

// Serves the library's own source files, one page and one worker script.
const startServer = () => new Promise((resolve) => {
  const server = http.createServer((request, response) => {
    const { pathname } = new URL(request.url, 'http://localhost');
    const send = (type, body) => {
      response.writeHead(200, { 'Content-Type': `${type}; charset=utf-8`, 'Cache-Control': 'no-store' });
      response.end(body);
    };
    if (pathname === '/page.html') return send('text/html', PAGE);
    if (pathname === '/worker.js') return send('text/javascript', WORKER);
    if (pathname === '/arriving.ttf') {
      response.writeHead(200, { 'Content-Type': 'font/ttf', 'Cache-Control': 'no-store' });
      return response.end(fs.readFileSync(path.join(ROOT, 'tests/fixtures/fonts/LiberationSans-Regular.ttf')));
    }
    const file = path.join(ROOT, pathname);
    if (pathname.startsWith('/src/') && pathname.endsWith('.js') && fs.existsSync(file)) {
      return send('text/javascript', fs.readFileSync(file));
    }
    response.writeHead(404);
    return response.end();
  });
  server.listen(0, '127.0.0.1', () => resolve(server));
});

// The darkest pixel of each column of a screenshot between two rows, as a
// share of black: what is inked there, on a white page.
const inkColumnsOf = async (png, top, bottom) => {
  const image = await loadImage(png);
  const canvas = createCanvas(image.width, image.height);
  const context = canvas.getContext('2d');
  context.drawImage(image, 0, 0);
  const first = Math.max(0, Math.floor(top));
  const last = Math.min(image.height, Math.ceil(bottom));
  const { data } = context.getImageData(0, first, image.width, last - first);
  const columns = new Float64Array(image.width);
  for (let i = 0; i < data.length; i += 4) {
    const column = (i / 4) % image.width;
    const ink = 1 - (data[i] + data[i + 1] + data[i + 2]) / 765;
    if (ink > columns[column]) columns[column] = ink;
  }
  return columns;
};

// Where the ink between two columns starts and ends, in pixels: the first
// and the last inked column, each taken as far in as it is inked.
const inkEdgesOf = (columns, from, to) => {
  let first = -1;
  let last = -1;
  for (let column = Math.max(0, Math.ceil(from)); column <= Math.min(columns.length - 1, Math.floor(to)); column += 1) {
    if (columns[column] > NOISE) {
      if (first < 0) first = column;
      last = column;
    }
  }
  return first < 0 ? null : [first + 1 - columns[first], last + columns[last]];
};

// The ink inside a window of a screenshot: its four edges in pixels, each
// edge pixel taken as far in as it is inked; null where the window is empty.
const inkBoxOf = async (png, { left = 0, right = Infinity, top = 0, bottom = Infinity }) => {
  const image = await loadImage(png);
  const canvas = createCanvas(image.width, image.height);
  const context = canvas.getContext('2d');
  context.drawImage(image, 0, 0);
  const firstColumn = Math.max(0, Math.ceil(left));
  const firstRow = Math.max(0, Math.ceil(top));
  const width = Math.min(image.width, Math.floor(right)) - firstColumn;
  const height = Math.min(image.height, Math.floor(bottom)) - firstRow;
  const { data } = context.getImageData(firstColumn, firstRow, width, height);
  const columns = new Float64Array(width);
  const rows = new Float64Array(height);
  for (let i = 0; i < data.length; i += 4) {
    const column = (i / 4) % width;
    const row = Math.floor(i / 4 / width);
    const ink = 1 - (data[i] + data[i + 1] + data[i + 2]) / 765;
    if (ink > columns[column]) columns[column] = ink;
    if (ink > rows[row]) rows[row] = ink;
  }
  const across = inkEdgesOf(columns, 0, Infinity);
  const down = inkEdgesOf(rows, 0, Infinity);
  if (across === null) return null;
  return { left: firstColumn + across[0], right: firstColumn + across[1], top: firstRow + down[0], bottom: firstRow + down[1] };
};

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
  let origin;

  beforeAll(async () => {
    server = await startServer();
    origin = `http://127.0.0.1:${server.address().port}`;
    browser = await engine.launch();
    const context = await browser.newContext({ deviceScaleFactor: 1 });
    page = await context.newPage();
    await page.goto(`${origin}/page.html`);
    await page.waitForFunction(() => typeof window.BlissSVGBuilder === 'function');
  });

  afterAll(async () => {
    await browser?.close();
    await new Promise((resolve) => { server.close(resolve); });
  });

  // Builds the input in the page, shows the picture at SCALE and answers what
  // was built with a screenshot of it.
  const builtInPage = async (input) => {
    const built = await page.evaluate(({ code, scale }) => {
      const builder = new window.BlissSVGBuilder(code);
      const holder = document.getElementById('out');
      holder.innerHTML = builder.svgCode;
      const svg = holder.firstElementChild;
      const viewBox = svg.getAttribute('viewBox').split(' ').map(Number);
      svg.setAttribute('width', viewBox[2] * scale);
      svg.setAttribute('height', viewBox[3] * scale);
      svg.style.display = 'block';
      return {
        svg: builder.svgCode,
        warnings: builder.warnings,
        viewBox,
        characters: builder.elements.children[0].children.map(({ x, width }) => ({ x, width })),
      };
    }, { code: input, scale: SCALE });
    await page.setViewportSize({
      width: Math.ceil(built.viewBox[2] * SCALE) + 16,
      height: Math.ceil(built.viewBox[3] * SCALE) + 16,
    });
    const png = await page.locator('#out svg').screenshot({ type: 'png' });
    const pixelOf = (x) => (x - built.viewBox[0]) * SCALE;
    const rowOf = (y) => (y - built.viewBox[1]) * SCALE;
    const unitOf = (pixel) => built.viewBox[0] + pixel / SCALE;
    return { ...built, png, pixelOf, rowOf, unitOf };
  };

  const builtInWorker = (input) => page.evaluate((code) => new Promise((resolve, reject) => {
    const worker = new Worker('/worker.js', { type: 'module' });
    worker.onmessage = ({ data }) => { worker.terminate(); resolve(data); };
    worker.onerror = (event) => { worker.terminate(); reject(new Error(event.message ?? 'the worker failed')); };
    worker.postMessage(code);
  }), input);

  describe('when the device draws an inline text between two symbols', () => {
    it.each(DEVICE_TEXTS)('stands the ink of %s the character gap from each symbol', async (text) => {
      const built = await builtInPage(`B313/!${text}!/B313`);
      expect(built.warnings).toEqual([]);
      expect(built.svg.split('<text')).toHaveLength(2);
      expect(built.svg).not.toContain('h2v4h-2z');

      const [before, run, after] = built.characters;
      const lineHalf = 0.25;
      const columns = await inkColumnsOf(built.png, 0, Infinity);
      const edges = inkEdgesOf(
        columns,
        built.pixelOf(before.x + before.width + lineHalf) + 3,
        built.pixelOf(after.x - lineHalf) - 3,
      );
      expect(edges, 'no ink between the two symbols').not.toBeNull();
      const [inkLeft, inkRight] = edges.map(built.unitOf);
      expect(Math.abs(inkLeft - (before.x + before.width) - CHARACTER_GAP)).toBeLessThan(TOLERANCE);
      expect(Math.abs(after.x - inkRight - CHARACTER_GAP)).toBeLessThan(TOLERANCE);
      // the room the layout gave the text is the room of that ink
      expect(Math.abs(inkLeft - run.x)).toBeLessThan(TOLERANCE);
      expect(Math.abs(inkRight - (run.x + run.width))).toBeLessThan(TOLERANCE);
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
