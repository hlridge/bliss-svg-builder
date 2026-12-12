import { describe, it, expect, vi, afterEach } from 'vitest';

/**
 * Pins how the device-text module carries a letter spacing: a run measured
 * on a canvas set to the spacing, and the `<text>` element written with it.
 *
 * Covers:
 * - `deviceRunMeasurer()` asked for a run with a spacing: the canvas it
 *   measures on, the length without the room a canvas adds after the last
 *   letter, the ink edges, the spacing it answers, what it remembers.
 * - The runs it measures with no spacing whatever is asked: a run written
 *   from right to left, and a text the canvas does not space.
 * - `advanceOf` with a spacing: the length of a part of a spaced run.
 * - `deviceTextElement()` with a spacing.
 *
 * Does NOT cover:
 * - Measuring with no spacing and everything else about the element, see
 *   `bliss-text-measure.test.js`.
 * - Where the letters of a spaced run stand, see
 *   `bliss-text-run.whole-run-letter-space.test.js`.
 * - A real canvas: the one here is a fake. The three engines are in
 *   `tests/browser/`.
 */

const SIZE = 5;
const GREEK = 'Γεια';
const SHALOM = String.fromCodePoint(0x05E9, 0x05DC, 0x05D5, 0x05DD);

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

// A document whose canvas gives every letter half an em and, where `spaces`
// is true, its letter spacing after each letter, the last one too, as the
// engines do. The ink lies a tenth of an em in from the first letter's start
// and from the last letter's end. `log` holds what was measured and drawn,
// each with the letter spacing the canvas had then, and the pixel reads.
const spacingDocument = ({ spaces = true } = {}) => {
  const log = { measured: [], drawn: [], reads: 0 };
  const createElement = () => {
    let rect = null;
    let bar = null;
    const context = {
      clearRect: () => { rect = null; bar = null; },
      fillRect: (x, y, w, h) => { rect = { x, y, w, h }; },
      getImageData: (x, y, W, H) => { log.reads += 1; return { data: alphaOf(W, H, rect, bar) }; },
    };
    const em = () => parseFloat(context.font);
    const room = () => (spaces ? parseFloat(context.letterSpacing) : 0);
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

afterEach(() => vi.unstubAllGlobals());

describe('deviceRunMeasurer letter spacing', () => {
  describe('when a run is measured with a letter spacing', () => {
    it('measures and draws on a canvas set to the spacing, in the pixels it measures in', async () => {
      const document = spacingDocument();
      const { deviceRunMeasurer } = await load(document);
      deviceRunMeasurer()(GREEK, SIZE, 0.5);
      expect(document.log.measured).toContainEqual([GREEK, '10px']);
      expect(document.log.drawn).toEqual([[GREEK, '10px']]);
    });

    // the canvas answers 12: four letters of 2.5 and four rooms of 0.5
    it('answers the length of the run without the room a canvas adds after the last letter', async () => {
      const { deviceRunMeasurer } = await load(spacingDocument());
      expect(deviceRunMeasurer()(GREEK, SIZE, 0.5).advance).toBeCloseTo(11.5, 10);
    });

    it('answers the ink edges of the run as it is drawn with the spacing', async () => {
      const { deviceRunMeasurer } = await load(spacingDocument());
      const { inkLeft, inkRight, trusted } = deviceRunMeasurer()(GREEK, SIZE, 0.5);
      expect([inkLeft, inkRight, trusted]).toEqual([0.5, 11, true]);
    });

    it('answers the spacing it measured with', async () => {
      const { deviceRunMeasurer } = await load(spacingDocument());
      expect(deviceRunMeasurer()(GREEK, SIZE, 0.5).spacing).toBe(0.5);
    });

    it('narrows the run by a negative spacing', async () => {
      const document = spacingDocument();
      const { deviceRunMeasurer } = await load(document);
      const measured = deviceRunMeasurer()(GREEK, SIZE, -0.2);
      expect(document.log.drawn).toEqual([[GREEK, '-4px']]);
      expect(measured.spacing).toBe(-0.2);
      expect(measured.advance).toBeCloseTo(9.4, 10);
    });

    it('measures again for another spacing and remembers each', async () => {
      const document = spacingDocument();
      const { deviceRunMeasurer } = await load(document);
      const measurer = deviceRunMeasurer();
      const first = measurer(GREEK, SIZE, 0.5);
      const other = measurer(GREEK, SIZE, 0.25);
      const again = measurer(GREEK, SIZE, 0.5);
      expect([first.advance, other.advance, again.advance]).toEqual([11.5, 10.75, 11.5]);
      expect(document.log.drawn).toEqual([[GREEK, '10px'], [GREEK, '5px']]);
    });
  });

  describe('when no spacing is asked for', () => {
    it.each([[undefined], [0]])('measures on a canvas with no letter spacing for %s and answers no spacing', async (asked) => {
      const document = spacingDocument();
      const { deviceRunMeasurer } = await load(document);
      const measured = deviceRunMeasurer()(GREEK, SIZE, asked);
      expect(document.log.drawn).toEqual([[GREEK, '0px']]);
      expect(measured.advance).toBe(10);
      expect(measured).not.toHaveProperty('spacing');
    });

    it.each([[NaN], [Infinity], ['1'], [null]])('takes %s, which is no number, for no spacing', async (asked) => {
      const document = spacingDocument();
      const { deviceRunMeasurer } = await load(document);
      const measured = deviceRunMeasurer()(GREEK, SIZE, asked);
      expect(document.log.drawn).toEqual([[GREEK, '0px']]);
      expect(measured.advance).toBe(10);
      expect(measured).not.toHaveProperty('spacing');
    });
  });

  describe('when the run is written from right to left', () => {
    it('measures it with no spacing and answers none', async () => {
      const document = spacingDocument();
      const { deviceRunMeasurer } = await load(document);
      const measured = deviceRunMeasurer()(SHALOM, SIZE, 0.5);
      expect(document.log.measured.every(([, spacing]) => spacing === '0px')).toBe(true);
      expect(document.log.drawn).toEqual([[SHALOM, '0px']]);
      expect([measured.direction, measured.advance]).toEqual(['rtl', 10]);
      expect(measured).not.toHaveProperty('spacing');
    });
  });

  describe('when the canvas does not space the text', () => {
    // a canvas that knows no letter spacing would measure the run unspaced
    // while the element is drawn spaced: the run is then left unspaced
    it('measures it with no spacing and answers none', async () => {
      const document = spacingDocument({ spaces: false });
      const { deviceRunMeasurer } = await load(document);
      const measured = deviceRunMeasurer()(GREEK, SIZE, 0.5);
      expect(document.log.drawn).toEqual([[GREEK, '0px']]);
      expect([measured.advance, measured.inkRight]).toEqual([10, 9.5]);
      expect(measured).not.toHaveProperty('spacing');
    });
  });

  describe('when asked for the length of a part of a spaced run', () => {
    it('answers the part as long as it is with the spacing between its letters', async () => {
      const { deviceRunMeasurer } = await load(spacingDocument());
      const { advanceOf } = deviceRunMeasurer();
      expect(advanceOf('Γε', SIZE, 'ltr', 0.5)).toBeCloseTo(5.5, 10);
      expect(advanceOf('Γ', SIZE, 'ltr', 0.5)).toBeCloseTo(2.5, 10);
    });

    it('measures the part on a canvas set to the spacing, and reads no pixel', async () => {
      const document = spacingDocument();
      const { deviceRunMeasurer } = await load(document);
      deviceRunMeasurer().advanceOf('Γε', SIZE, 'ltr', 0.5);
      expect(document.log.measured).toEqual([['Γε', '10px']]);
      expect(document.log.reads).toBe(0);
    });

    it('answers the length with no spacing where none is given', async () => {
      const document = spacingDocument();
      const { deviceRunMeasurer } = await load(document);
      expect(deviceRunMeasurer().advanceOf('Γε', SIZE, 'ltr')).toBe(5);
      expect(document.log.measured).toEqual([['Γε', '0px']]);
    });

    it('takes a spacing that is no number for none', async () => {
      const { deviceRunMeasurer } = await load(spacingDocument());
      expect(deviceRunMeasurer().advanceOf('Γε', SIZE, 'ltr', NaN)).toBe(5);
    });

    it('does not take the length with one spacing for the length with another', async () => {
      const { deviceRunMeasurer } = await load(spacingDocument());
      const { advanceOf } = deviceRunMeasurer();
      expect(advanceOf('Γε', SIZE, 'ltr', 0.5)).toBeCloseTo(5.5, 10);
      expect(advanceOf('Γε', SIZE, 'ltr', 0)).toBe(5);
      expect(advanceOf('Γε', SIZE, 'ltr', 0.5)).toBeCloseTo(5.5, 10);
    });
  });
});

describe('deviceTextElement letter spacing', () => {
  describe('when the run has a letter spacing', () => {
    it('writes it as the letter spacing of the element, in the units of the picture', async () => {
      const { deviceTextElement } = await load(spacingDocument());
      expect(elementWith(deviceTextElement, { spacing: 0.5 })).toContain(';letter-spacing:0.5px;word-spacing:0;');
    });

    it('writes a negative one, and any to four decimals', async () => {
      const { deviceTextElement } = await load(spacingDocument());
      expect(elementWith(deviceTextElement, { spacing: -0.2 })).toContain(';letter-spacing:-0.2px;');
      expect(elementWith(deviceTextElement, { spacing: 0.123456 })).toContain(';letter-spacing:0.1235px;');
    });

    it('changes nothing else of the element', async () => {
      const { deviceTextElement } = await load(spacingDocument());
      expect(elementWith(deviceTextElement, { spacing: 0.5 }).replace('letter-spacing:0.5px', 'letter-spacing:0'))
        .toBe(elementWith(deviceTextElement, {}));
    });
  });

  describe('when it has none', () => {
    it('writes a letter spacing of 0, as for a run with no spacing given', async () => {
      const { deviceTextElement } = await load(spacingDocument());
      expect(elementWith(deviceTextElement, { spacing: 0 })).toBe(elementWith(deviceTextElement, {}));
      expect(elementWith(deviceTextElement, { spacing: 0 })).toContain(';letter-spacing:0;word-spacing:0;');
    });
  });
});
