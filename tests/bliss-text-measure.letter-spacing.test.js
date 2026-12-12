import { describe, it, expect, vi, afterEach } from 'vitest';

/**
 * Pins that the device-text module measures nothing with a letter spacing,
 * and how `deviceTextElement` writes a run whose letters are spaced: one
 * `<tspan x>` a letter, each at its own place, and no letter spacing.
 *
 * Covers:
 * - `deviceRunMeasurer()` handed a spacing after the size: the canvas it
 *   measures and draws on has none, the answer is the run as its font makes
 *   it and names no spacing, and the run is measured once whatever is handed.
 * - `advanceOf` handed a spacing after the direction: the font's own length.
 * - `deviceTextElement()` given the letters of a run: what it writes for
 *   each, and that nothing else of the element changes.
 * - `deviceTextElement()` given none: the text itself, whatever spacing is
 *   handed with it.
 *
 * Does NOT cover:
 * - Measuring a run and everything else about the element, see
 *   `bliss-text-measure.test.js`.
 * - Where the letters of a spaced run stand and which runs are spaced, see
 *   `bliss-text-run.whole-run-letter-space.test.js`.
 * - A real canvas: the one here is a fake. The three engines are in
 *   `tests/browser/`.
 */

const SIZE = 5;
const GREEK = 'Γεια';

// The alpha of a canvas W by H that holds a filled rectangle or a bar of ink
// ten rows high, as getImageData answers it.
const alphaOf = (W, H, rect, bar) => {
  const data = new Uint8ClampedArray(W * H * 4);
  for (let row = 0; row < H; row += 1) {
    for (let column = 0; column < W; column += 1) {
      const inRect = rect && column >= rect.x && column < rect.x + rect.w && row >= rect.y && row < rect.y + rect.h;
      const inBar = bar && row < 10 && column >= bar[0] && column < bar[1];
      data[(row * W + column) * 4 + 3] = inRect || inBar ? 255 : 0;
    }
  }
  return data;
};

// A document whose canvas gives every letter half an em and its letter
// spacing after each letter, the last one too, as the engines do. The ink
// lies a tenth of an em in from the first letter's start and from the last
// letter's end. `log` holds what was measured and drawn, each with the letter
// spacing the canvas had then.
const spacingDocument = () => {
  const log = { measured: [], drawn: [] };
  const createElement = () => {
    let rect = null;
    let bar = null;
    const context = {
      clearRect: () => { rect = null; bar = null; },
      fillRect: (x, y, w, h) => { rect = { x, y, w, h }; },
      getImageData: (x, y, W, H) => ({ data: alphaOf(W, H, rect, bar) }),
    };
    const em = () => parseFloat(context.font);
    const room = () => parseFloat(context.letterSpacing);
    const widthOf = (text) => [...text].length * (0.5 * em() + room());
    context.measureText = (text) => { log.measured.push([text, context.letterSpacing]); return { width: widthOf(text) }; };
    context.fillText = (text, x) => {
      log.drawn.push([text, context.letterSpacing]);
      rect = null;
      bar = [x + 0.1 * em(), x + widthOf(text) - room() - 0.1 * em()];
    };
    return { width: 300, height: 150, getContext: () => context };
  };
  return { createElement, documentElement: {}, log };
};

// The module remembers what it measured, so each test loads it anew.
const load = async (document) => {
  vi.resetModules();
  vi.stubGlobal('document', document);
  vi.stubGlobal('SVGTextContentElement', class { getComputedTextLength() { return 0; } });
  return import('../src/lib/bliss-text-measure.js');
};
const elementWith = (deviceTextElement, more) => deviceTextElement({
  text: GREEK, x: 1, y: 16, size: SIZE, lang: '', direction: 'ltr', advance: 10, fill: '#000000', ...more,
});
// The letters of the Greek word as a spaced run holds them: each letter and
// where it is written from, along the run.
const GREEK_LETTERS = [{ text: 'Γ', x: 0 }, { text: 'ε', x: 3 }, { text: 'ι', x: 5.5 }, { text: 'α', x: 7.25 }];

afterEach(() => vi.unstubAllGlobals());

describe('deviceRunMeasurer letter spacing', () => {
  describe('when a run is asked for with a letter spacing after its size', () => {
    it('measures and draws the run on a canvas with no letter spacing', async () => {
      const document = spacingDocument();
      const { deviceRunMeasurer } = await load(document);
      deviceRunMeasurer()(GREEK, SIZE, 0.5);
      expect(document.log.measured).toEqual([[GREEK, '0px']]);
      expect(document.log.drawn).toEqual([[GREEK, '0px']]);
    });

    it('answers the run as its font makes it, and names no spacing', async () => {
      const { deviceRunMeasurer } = await load(spacingDocument());
      const measured = deviceRunMeasurer()(GREEK, SIZE, 0.5);
      expect([measured.advance, measured.inkLeft, measured.inkRight, measured.trusted]).toEqual([10, 0.5, 9.5, true]);
      expect(measured).not.toHaveProperty('spacing');
    });

    it('measures the run once, whatever spacing comes with it', async () => {
      const document = spacingDocument();
      const { deviceRunMeasurer } = await load(document);
      const measurer = deviceRunMeasurer();
      measurer(GREEK, SIZE, 0.5);
      measurer(GREEK, SIZE, -0.2);
      measurer(GREEK, SIZE);
      expect(document.log.drawn).toEqual([[GREEK, '0px']]);
    });
  });

  describe('when the length of a part is asked for with a letter spacing after its direction', () => {
    it('answers the font\'s own length of the part, measured with no letter spacing', async () => {
      const document = spacingDocument();
      const { deviceRunMeasurer } = await load(document);
      expect(deviceRunMeasurer().advanceOf('Γε', SIZE, 'ltr', 0.5)).toBe(5);
      expect(document.log.measured).toEqual([['Γε', '0px']]);
    });

    it('measures the part once, whatever spacing comes with it', async () => {
      const document = spacingDocument();
      const { deviceRunMeasurer } = await load(document);
      const { advanceOf } = deviceRunMeasurer();
      advanceOf('Γε', SIZE, 'ltr', 0.5);
      advanceOf('Γε', SIZE, 'ltr', -3);
      advanceOf('Γε', SIZE, 'ltr');
      expect(document.log.measured).toHaveLength(1);
    });
  });
});

describe('deviceTextElement letter spacing', () => {
  describe('when the run is given with its letters', () => {
    it('writes one tspan a letter, each at the run\'s own x plus the letter\'s place', async () => {
      const { deviceTextElement } = await load(spacingDocument());
      expect(elementWith(deviceTextElement, { letters: GREEK_LETTERS })).toContain(
        '><tspan x="1">Γ</tspan><tspan x="4">ε</tspan><tspan x="6.5">ι</tspan><tspan x="8.25">α</tspan></text>',
      );
    });

    it('writes no letter spacing', async () => {
      const { deviceTextElement } = await load(spacingDocument());
      expect(elementWith(deviceTextElement, { letters: GREEK_LETTERS })).toContain(';letter-spacing:0;word-spacing:0;');
    });

    it('changes nothing of the element but what it holds', async () => {
      const { deviceTextElement } = await load(spacingDocument());
      expect(elementWith(deviceTextElement, { letters: GREEK_LETTERS }).replace(/<tspan x="[^"]*">|<\/tspan>/g, ''))
        .toBe(elementWith(deviceTextElement, {}));
    });

    it('writes a place to four decimals', async () => {
      const { deviceTextElement } = await load(spacingDocument());
      expect(elementWith(deviceTextElement, { letters: [{ text: 'Γ', x: 0 }, { text: 'ε', x: 1.23456 }] }))
        .toContain('<tspan x="2.2346">ε</tspan>');
    });

    // a spacing under zero by more than a letter is wide puts a letter left
    // of the one before it, and of the run's own start
    it('writes a letter whose place is under zero left of the run\'s start', async () => {
      const { deviceTextElement } = await load(spacingDocument());
      expect(elementWith(deviceTextElement, { letters: [{ text: 'Γ', x: 0 }, { text: 'ε', x: -3 }] }))
        .toContain('<tspan x="1">Γ</tspan><tspan x="-2">ε</tspan>');
    });

    it('writes a letter as markup holds it', async () => {
      const { deviceTextElement } = await load(spacingDocument());
      expect(elementWith(deviceTextElement, { letters: [{ text: '<', x: 0 }, { text: '&', x: 2 }] }))
        .toContain('><tspan x="1">&lt;</tspan><tspan x="3">&amp;</tspan></text>');
    });

    it('keeps a letter written in several code points in one tspan', async () => {
      const { deviceTextElement } = await load(spacingDocument());
      const accented = `e${String.fromCodePoint(0x301)}`;
      expect(elementWith(deviceTextElement, { letters: [{ text: accented, x: 0 }, { text: 'λ', x: 2 }] }))
        .toContain(`><tspan x="1">${accented}</tspan><tspan x="3">λ</tspan></text>`);
    });
  });

  describe('when it is given no letters', () => {
    it('writes the text itself, in no tspan', async () => {
      const { deviceTextElement } = await load(spacingDocument());
      const element = elementWith(deviceTextElement, {});
      expect(element).toContain(`>${GREEK}</text>`);
      expect(element).not.toContain('tspan');
    });

    it('writes a letter spacing of 0, whatever spacing is handed with the run', async () => {
      const { deviceTextElement } = await load(spacingDocument());
      expect(elementWith(deviceTextElement, { spacing: 0.5 })).toBe(elementWith(deviceTextElement, {}));
      expect(elementWith(deviceTextElement, { spacing: 0.5 })).toContain(';letter-spacing:0;word-spacing:0;');
    });
  });
});
