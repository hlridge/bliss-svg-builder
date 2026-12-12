import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadImage, createCanvas } from 'canvas';

/**
 * What the tests that drive real browsers (`tests/browser/`) share: a server
 * for the library's own source, a picture built and shown in a page, and the
 * ink read back from a screenshot of it.
 */

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

// Screen pixels to one unit of the picture, and how far the ink read from a
// screenshot may stand from where the layout says it is.
export const SCALE = 60;
export const TOLERANCE = 0.05;
// Under this share of a pixel a column counts as empty.
const NOISE = 0.1;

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

// Serves the library's own source files, one page (`/page.html`), one worker
// script (`/worker.js`) and one font file (`/arriving.ttf`).
export const startSourceServer = () => new Promise((resolve) => {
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

export const originOf = (server) => `http://127.0.0.1:${server.address().port}`;

// The darkest pixel of each column of a screenshot between two rows, as a
// share of black: what is inked there, on a white page.
export const inkColumnsOf = async (png, top, bottom) => {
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
export const inkEdgesOf = (columns, from, to) => {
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
export const inkBoxOf = async (png, { left = 0, right = Infinity, top = 0, bottom = Infinity }) => {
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

// How far the two screenshots differ where they differ most: the largest
// difference of one pixel, as a share of the way from white to black (1 where
// the two are not the same size).
export const largestPixelDifferenceOf = async (png, other) => {
  const [first, second] = await Promise.all([loadImage(png), loadImage(other)]);
  if (first.width !== second.width || first.height !== second.height) return 1;
  const dataOf = (image) => {
    const context = createCanvas(image.width, image.height).getContext('2d');
    context.drawImage(image, 0, 0);
    return context.getImageData(0, 0, image.width, image.height).data;
  };
  const [a, b] = [dataOf(first), dataOf(second)];
  let largest = 0;
  for (let i = 0; i < a.length; i += 4) {
    const difference = Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
    if (difference > largest) largest = difference;
  }
  return largest / 765;
};

// Builds the input in the page (one that `startSourceServer` served), shows
// the picture at SCALE and answers what was built with a screenshot of it:
// the characters of the first word, each with its letter and its parts, and
// the way between the picture's units and the screenshot's pixels.
export const pictureBuiltIn = async (page, input) => {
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
      characters: builder.elements.children[0].children.map(({ x, width, char, children }) => ({
        x, width, char, parts: children.map((part) => ({ x: part.x, width: part.width })),
      })),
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
