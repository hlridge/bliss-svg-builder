import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { chromium, firefox, webkit } from 'playwright';
import {
  TOLERANCE, startSourceServer, originOf, inkColumnsOf, inkEdgesOf, largestPixelDifferenceOf, pictureBuiltIn,
} from '../utils/browser-pictures.js';

/**
 * Pins, in real browsers, the letters of a text the device's own font draws:
 * the text is drawn once and is one character a letter, and each letter
 * stands where the font draws it. Run by `pnpm run test:browser`, in
 * Chromium, Firefox and WebKit as Playwright ships them.
 *
 * Covers:
 * - One character for each letter, in the order written, from the right end
 *   for a text from right to left; one text element for the text.
 * - Each letter's place: with every letter written as a text element of its
 *   own at its place, the screen shows the picture of the text drawn whole.
 * - A letter as a later part of a character stands by its box, as the same
 *   letter does as a character, and is written from one cut before its place.
 * - A `letter-space` far under zero, on a text the device draws and on
 *   built-in letters: the picture shows every letter, none cut off at its
 *   left edge.
 * - `letter-space`: the text is written letter by letter, and the letters
 *   stand the number further apart on the screen as in the layout, also in
 *   the texts an engine spaces wrongly when it is told a letter spacing (a
 *   mark written apart from its letter, an emoji joined from several, pairs
 *   a font kerns or joins, Thai, Hindi); every letter is drawn where the
 *   layout has it; a number under zero; a text from right to left is drawn
 *   as without it.
 *
 * Does NOT cover:
 * - Where the text stands among symbols, captions, style rules of the page,
 *   workers, see `BlissSVGBuilder.device-text.browser.test.js`.
 * - A joined script (Arabic) letter by letter: written apart its letters
 *   lose their joins, and their places are near, not exact.
 * - Safari itself: Playwright's WebKit is not it. The way a spaced text is
 *   written here was measured exact in real Safari on a page of its own
 *   (2026-12-12, nine texts).
 * - The same rules on a fake device, see
 *   `tests/BlissSVGBuilder.font-run-letters.test.js` and
 *   `tests/BlissSVGBuilder.font-run-letter-space.test.js`.
 */

// What every letter's box is cut by at each end of the room its font gives it.
const CUT = 136 / 356;
// A letter that stands a fifth of a screen pixel from where the text drawn
// whole has it changes a pixel by more than this share of its range
// (measured where it stands right: 0.10 at most, from how each engine rounds
// a text's start).
const SAME_PICTURE = 0.2;

// Texts no built-in letter shape draws whole, with the way each is written.
// The accents of the first are part of their letters (composed).
const DEVICE_TEXTS = [
  ['Việt Nam'.normalize('NFC'), 'ltr'],
  ['Γεια σου', 'ltr'],
  ['日本語', 'ltr'],
  ['AVλ', 'ltr'],
  ['नमस्ते', 'ltr'],
  ['שלום', 'rtl'],
  ['مرحبا', 'rtl'],
];
// Arabic joins its letters, so it is not one of the texts read letter by letter.
const SEPARATE_LETTER_TEXTS = DEVICE_TEXTS.map(([text]) => text).filter((text) => text !== 'مرحبا');
const textsWritten = (direction) => DEVICE_TEXTS.filter(([, way]) => way === direction).map(([text]) => text);
// Texts that an engine told a letter spacing draws wider than its canvas
// measures them: marks written apart from their letters, an emoji joined
// from three, pairs a font kerns, a pair a font may join, Thai and Hindi.
const HARD_TO_SPACE_TEXTS = [
  'Việt Nam'.normalize('NFD'),
  'étéλ'.normalize('NFD'),
  `a${String.fromCodePoint(0x1F468, 0x200D, 0x1F469, 0x200D, 0x1F467)}b`,
  'AVAVAVệ',
  'officeλ',
  'ที่นี่',
  'हिंदी',
];

const lettersOf = (built) => built.characters.slice(1, -1);
const spanOf = (letters) =>
  Math.max(...letters.map((letter) => letter.x + letter.width)) - Math.min(...letters.map((letter) => letter.x));

describe.each([
  ['Chromium', chromium],
  ['Firefox', firefox],
  ['WebKit', webkit],
])('BlissSVGBuilder font run letters in %s', (_, engine) => {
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
  // Where the ink right of a place starts and ends, in the picture's units.
  const inkRightOf = async (built, x) =>
    inkEdgesOf(await inkColumnsOf(built.png, 0, Infinity), built.pixelOf(x), Infinity).map(built.unitOf);

  describe('when the device draws a text between two symbols', () => {
    it.each(DEVICE_TEXTS)('makes one character for each letter of %s, in the order written, and one text element', async (text, direction) => {
      const built = await builtInPage(`B313/!${text}!/B313`);
      const letters = lettersOf(built);
      expect(letters.map((letter) => letter.char).join('')).toBe(text);
      expect(built.svg.split('<text')).toHaveLength(2);

      const places = letters.map((letter) => letter.x);
      const leftToRight = [...places].sort((a, b) => a - b);
      expect(places).toEqual(direction === 'ltr' ? leftToRight : leftToRight.reverse());
      expect(new Set(places).size).toBe(places.length);
    });

    // note: a bracket written before a text is on every letter, and a letter
    // with something of its own is drawn apart from its neighbours
    it.each(SEPARATE_LETTER_TEXTS)('draws every letter of %s where the text drawn whole has it: written apart, the letters give the same picture', async (text) => {
      const whole = await builtInPage(`B313/!${text}!/B313`);
      const apart = await builtInPage(`B313/[color=#000000]!${text}!/B313`);
      expect(apart.svg.split('<text')).toHaveLength(lettersOf(whole).length + 1);
      expect(apart.characters).toEqual(whole.characters);
      expect(await largestPixelDifferenceOf(apart.png, whole.png)).toBeLessThan(SAME_PICTURE);
    });
  });

  describe('when a letter the device draws is a later part of a character', () => {
    it.each(['λ', 'ש'])('stands %s by its box, as far from its place as the same letter stands from its box as a character', async (letter) => {
      const asPart = await builtInPage(`B313;!${letter}!:12,0`);
      const asCharacter = await builtInPage(`B313/!${letter}!`);
      expect(asPart.warnings).toEqual([]);
      const part = asPart.characters[0].parts[1];
      const character = asCharacter.characters[1];
      expect(part.x).toBe(12);
      expect(part.width).toBeCloseTo(character.width, 6);

      const [partLeft, partRight] = await inkRightOf(asPart, 9);
      const [characterLeft, characterRight] = await inkRightOf(asCharacter, 9);
      expect(Math.abs((partLeft - part.x) - (characterLeft - character.x))).toBeLessThan(TOLERANCE);
      expect(Math.abs((partRight - part.x) - (characterRight - character.x))).toBeLessThan(TOLERANCE);
    });

    it('writes the letter from one cut before its place, in one text element', async () => {
      const built = await builtInPage('B313;!λ!:12,0');
      expect(built.svg).toContain(`<text x="${parseFloat((12 - CUT).toFixed(4))}" `);
      expect(built.svg.split('<text')).toHaveLength(2);
    });

    it('draws the X spelling of the letter as its text', async () => {
      const asRun = await builtInPage('B313;Xλ:12,0');
      const asText = await builtInPage('B313;!λ!:12,0');
      expect(asRun.svg).toBe(asText.svg);
    });
  });

  describe('when letter-space is written', () => {
    const NUMBER = 0.5;
    const inkWidthOf = async (built) => {
      const before = built.characters[0];
      const edges = inkEdgesOf(
        await inkColumnsOf(built.png, 0, Infinity),
        built.pixelOf(before.x + before.width + 0.25) + 3,
        built.pixelOf(built.characters.at(-1).x - 0.25) - 3,
      );
      return (edges[1] - edges[0]) / (built.pixelOf(1) - built.pixelOf(0));
    };

    it.each([...textsWritten('ltr'), ...HARD_TO_SPACE_TEXTS])('stands the letters of %s the number further apart, on the screen as in the layout', async (text) => {
      const plain = await builtInPage(`B313/!${text}!/B313`);
      const spaced = await builtInPage(`[letter-space=${NUMBER}]||B313/!${text}!/B313`);
      const gaps = lettersOf(plain).length - 1;
      expect(spaced.svg).toContain(';letter-spacing:0;');
      expect(spaced.svg.split('<text')).toHaveLength(2);
      expect(spaced.svg.split('<tspan')).toHaveLength(gaps + 2);
      // to the four decimals a picture is written with: a canvas answers a
      // length as a single-precision number
      expect(spanOf(lettersOf(spaced)) - spanOf(lettersOf(plain))).toBeCloseTo(NUMBER * gaps, 4);
      expect(Math.abs((await inkWidthOf(spaced)) - (await inkWidthOf(plain)) - NUMBER * gaps)).toBeLessThan(TOLERANCE);
    });

    // note: a bracket written before a text is on every letter, and a letter
    // with something of its own is drawn apart, as a text element of its own
    it.each(textsWritten('ltr'))('draws every spaced letter of %s where the layout has it: written apart, the letters give the same picture', async (text) => {
      const whole = await builtInPage(`[letter-space=${NUMBER}]||B313/!${text}!/B313`);
      const apart = await builtInPage(`[letter-space=${NUMBER}]||B313/[color=#000000]!${text}!/B313`);
      expect(apart.svg.split('<text')).toHaveLength(lettersOf(whole).length + 1);
      expect(apart.characters).toEqual(whole.characters);
      expect(await largestPixelDifferenceOf(apart.png, whole.png)).toBeLessThan(SAME_PICTURE);
    });

    // a symbol, the letters, a symbol: the first letter stays, each later
    // letter moves by the number for each letter before it, and the symbol
    // after the text moves with the last letter. Counted from the first
    // symbol: where a letter is carried left of it, the whole line moves
    // right to make room.
    it.each([
      ['Γι', -1.2], ['Γι', -1.3], ['Kιμ', -1.5], ['Γεια', -3], ['Γεια', -5], ['Γεια', -10],
    ])('moves every letter of %s by %s for each letter before it, and draws each where it stands', async (text, number) => {
      const plain = await builtInPage(`B313/!${text}!/B291`);
      const whole = await builtInPage(`[letter-space=${number}]||B313/!${text}!/B291`);
      const apart = await builtInPage(`[letter-space=${number}]||B313/[color=#000000]!${text}!/B291`);
      const count = lettersOf(plain).length;
      const fromFirst = (built) => built.characters.map((character) => character.x - built.characters[0].x);
      const moved = fromFirst(whole).map((x, index) => x - fromFirst(plain)[index]);
      const wanted = [0, ...lettersOf(plain).map((_, index) => index * number), (count - 1) * number];
      moved.forEach((distance, index) => expect(distance).toBeCloseTo(wanted[index], 4));
      expect(whole.svg.split('<tspan')).toHaveLength(count + 1);
      expect(apart.characters).toEqual(whole.characters);
      expect(await largestPixelDifferenceOf(apart.png, whole.png)).toBeLessThan(SAME_PICTURE);
    });

    // letters carried left of the first symbol: the line makes room for
    // them, so the picture starts at its leftmost letter and ends at its
    // rightmost. The picture has a margin of 0.75 at each side, and a
    // letter's ink may reach past its box into it (a K by 0.3): ink that was
    // cut off would start at the picture's very edge, -0.75.
    it.each([
      ['Γεια', -10], ['Karl', -10], ['Γεια', -50],
    ])('shows every letter of %s at %s: none cut off at the left, no empty stretch at the right', async (text, number) => {
      const built = await builtInPage(`[letter-space=${number}]||B313/!${text}!/B291`);
      const [inkStart, inkEnd] = inkEdgesOf(await inkColumnsOf(built.png, 0, Infinity), 0, Infinity).map(built.unitOf);
      const start = Math.min(...built.characters.map((character) => character.x));
      const end = Math.max(...built.characters.map((character) => character.x + character.width));
      expect(start).toBeCloseTo(0, 4);
      expect(built.viewBox[0]).toBe(-0.75);
      expect(built.viewBox[0] + built.viewBox[2]).toBeCloseTo(end + 0.75, 3);
      expect(inkStart).toBeGreaterThan(-0.2);
      expect(inkStart).toBeLessThan(1);
      expect(inkEnd).toBeGreaterThan(end - 1);
      expect(inkEnd).toBeLessThan(end + 0.75);
    });

    it.each(textsWritten('rtl'))('draws %s, written from right to left, as with nothing written', async (text) => {
      const plain = await builtInPage(`B313/!${text}!/B313`);
      const spaced = await builtInPage(`[letter-space=${NUMBER}]||B313/!${text}!/B313`);
      expect(spaced.svg).toBe(plain.svg);
    });
  });
});
