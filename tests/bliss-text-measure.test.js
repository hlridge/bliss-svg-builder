import { describe, it, expect, vi, afterEach } from 'vitest';

/**
 * Pins the device-text module: how a browser's own font is measured for a
 * run of text, and the `<text>` element written for it.
 *
 * Covers:
 * - `deviceTextMeasurer()`: null wherever the program is not a browser that
 *   lays out SVG text itself; the document's language.
 * - `measure()`: the advance, the ink edges read from the pixels of a canvas,
 *   the canvas set up so nothing is inherited, the read that cannot be
 *   trusted, the canvas that cannot be had, the answers remembered.
 * - `textDirection()` and `asXmlText()`.
 * - `deviceTextElement()`: the element as written, both directions.
 * - `deviceRunMeasurer()`: what it answers for a run, and the length of a
 *   part of a run (`advanceOf`), measured without reading a pixel.
 *
 * Does NOT cover:
 * - A real canvas or a real browser: the canvas here is a fake that paints
 *   what each test tells it to. The three engines are in `tests/browser/`.
 * - Where a run is placed in a picture, see `bliss-text-run.test.js` and
 *   `BlissSVGBuilder.device-text.test.js`.
 */

const SCALE = 20;
const STACK = "'Liberation Sans', sans-serif";

// A document with a canvas that paints by rule: `font(text, em)` answers the
// advance in pixels and the columns the ink covers, counted from where the
// text is drawn; a fraction covers its column by that much. `strength` is how
// black the ink gets where it covers a pixel whole.
const fakeDocument = ({ font, noise = false, refuseRead = false, noContext = false, strength = 1, lang, fonts } = {}) => {
  const log = { canvases: [], texts: [], reads: 0, readSizes: [] };
  const strengthAt = (column) => (typeof strength === 'function' ? strength(column) : strength);
  const createElement = vi.fn(() => {
    const canvas = { width: 300, height: 150, order: [] };
    let ink = null;
    let rect = null;
    const ctx = {
      clearRect: () => { ink = null; rect = null; },
      fillRect: (x, y, w, h) => { rect = { x, y, w, h }; },
      measureText: (text) => ({ width: font(text, parseFloat(ctx.font)).advance }),
      fillText: (text, x, y) => {
        log.texts.push({ text, x, y, lang: canvas.lang, width: canvas.width, ...ctx });
        const drawn = font(text, parseFloat(ctx.font)).ink;
        ink = drawn && { from: x + drawn[0], to: x + drawn[1], y };
      },
      getImageData: (x, y, W, H) => {
        log.reads += 1;
        log.readSizes.push([W, H]);
        if (refuseRead) throw new Error('refused');
        const data = new Uint8ClampedArray(W * H * 4);
        const cover = (column) => {
          if (!ink) return 0;
          return Math.max(0, Math.min(column + 1, ink.to) - Math.max(column, ink.from));
        };
        for (let row = 0; row < H; row += 1) {
          for (let column = 0; column < W; column += 1) {
            let alpha = 0;
            if (rect && column >= rect.x && column < rect.x + rect.w && row >= rect.y && row < rect.y + rect.h) alpha = 255;
            if (ink && row >= ink.y - 10 && row < ink.y) alpha = Math.round(255 * strengthAt(column) * cover(column));
            if (noise) alpha = (column * 7 + row * 13) % 251;
            data[(row * W + column) * 4 + 3] = alpha;
          }
        }
        return { data };
      },
    };
    canvas.getContext = () => (noContext ? null : ctx);
    log.canvases.push(canvas);
    return new Proxy(canvas, {
      // Sizing a canvas empties it, as in a browser.
      set: (target, key, value) => {
        target.order.push(key);
        target[key] = value;
        if (key === 'width' || key === 'height') { ink = null; rect = null; }
        return true;
      },
    });
  });
  return { createElement, documentElement: lang === undefined ? {} : { lang }, fonts, log };
};

// Every letter half an em wide; the ink a tenth of an em in from both ends.
const plainFont = (text, em) => {
  const advance = text.length * 0.5 * em;
  return { advance, ink: text.trim() === '' ? null : [0.1 * em, advance - 0.1 * em] };
};

const svgText = class { getComputedTextLength() { return 0; } };

// The module remembers what it measured, so each test loads it anew.
const load = async (document, withSvgText = svgText) => {
  vi.resetModules();
  if (document !== undefined) vi.stubGlobal('document', document);
  if (withSvgText !== null) vi.stubGlobal('SVGTextContentElement', withSvgText);
  return import('../src/lib/bliss-text-measure.js');
};

afterEach(() => vi.unstubAllGlobals());

describe('deviceTextMeasurer', () => {
  describe('when the program is not a browser that lays out SVG text', () => {
    it('answers null with no document at all', async () => {
      const { deviceTextMeasurer } = await load(undefined, null);
      expect(deviceTextMeasurer()).toBeNull();
    });

    it('answers null for a document that has a canvas and no SVG text layout', async () => {
      const { deviceTextMeasurer } = await load(fakeDocument({ font: plainFont }), null);
      expect(deviceTextMeasurer()).toBeNull();
    });

    it('answers null where SVG text is a name without the layout behind it', async () => {
      const { deviceTextMeasurer } = await load(fakeDocument({ font: plainFont }), class {});
      expect(deviceTextMeasurer()).toBeNull();
    });

    it('answers null where SVG text is laid out and there is no document to make a canvas in', async () => {
      const { deviceTextMeasurer } = await load(undefined);
      expect(deviceTextMeasurer()).toBeNull();
    });

    it('answers null for a document that makes no elements', async () => {
      const { deviceTextMeasurer } = await load({ documentElement: {} });
      expect(deviceTextMeasurer()).toBeNull();
    });
  });

  describe('when the program is such a browser', () => {
    it('answers a measurer', async () => {
      const { deviceTextMeasurer } = await load(fakeDocument({ font: plainFont }));
      expect(typeof deviceTextMeasurer().measure).toBe('function');
    });

    it.each([['sv', 'sv'], ['', ''], [undefined, ''], [' ja ', 'ja']])('reads the language %j of the document as %j', async (written, read) => {
      const { deviceTextMeasurer } = await load(fakeDocument({ font: plainFont, lang: written }));
      expect(deviceTextMeasurer().lang).toBe(read);
    });

    it('reads no language from a document without a root element', async () => {
      const document = fakeDocument({ font: plainFont });
      delete document.documentElement;
      const { deviceTextMeasurer } = await load(document);
      expect(deviceTextMeasurer().lang).toBe('');
    });
  });
});

describe('measure', () => {
  const measurerFor = async (document) => (await load(document)).deviceTextMeasurer();

  describe('when the canvas can be read', () => {
    it('answers the advance the font gives, in units', async () => {
      const measurer = await measurerFor(fakeDocument({ font: () => ({ advance: 200, ink: [10, 190] }) }));
      expect(measurer.measure('Karl', 5.7, '', 'ltr').advance).toBe(10);
    });

    it('finds the ink between its first and last column', async () => {
      const measurer = await measurerFor(fakeDocument({ font: () => ({ advance: 200, ink: [10, 190] }) }));
      const { inkLeft, inkRight, trusted } = measurer.measure('Karl', 5.7, '', 'ltr');
      expect(inkLeft).toBeCloseTo(0.5, 6);
      expect(inkRight).toBeCloseTo(9.5, 6);
      expect(trusted).toBe(true);
    });

    it('moves each edge in by how far its column is covered', async () => {
      const measurer = await measurerFor(fakeDocument({ font: () => ({ advance: 200, ink: [10.25, 190.5] }) }));
      const { inkLeft, inkRight } = measurer.measure('Karl', 5.7, '', 'ltr');
      expect(inkLeft).toBeCloseTo(10.25 / SCALE, 3);
      expect(inkRight).toBeCloseTo(190.5 / SCALE, 3);
    });

    it('finds ink that starts before the run and ends after it', async () => {
      const measurer = await measurerFor(fakeDocument({ font: () => ({ advance: 200, ink: [-12, 230] }) }));
      const { inkLeft, inkRight } = measurer.measure('fjord', 5.7, '', 'ltr');
      expect(inkLeft).toBeCloseTo(-0.6, 6);
      expect(inkRight).toBeCloseTo(11.5, 6);
    });

    it('makes room and reads again where the ink reaches the edge of the canvas', async () => {
      // Half an em of air is kept on each side: 57 pixels at this size.
      const document = fakeDocument({ font: () => ({ advance: 200, ink: [-80, 290] }) });
      const { inkLeft, inkRight } = (await measurerFor(document)).measure('Zapf', 5.7, '', 'ltr');
      expect(inkLeft).toBeCloseTo(-4, 6);
      expect(inkRight).toBeCloseTo(14.5, 6);
      expect(document.log.texts.length).toBeGreaterThan(1);
    });

    it.each([
      ['left', [-80, 190], [-4, 9.5]],
      ['right', [10, 290], [0.5, 14.5]],
    ])('makes room and reads again where the ink reaches the %s edge only', async (_, ink, edges) => {
      const document = fakeDocument({ font: () => ({ advance: 200, ink }) });
      const { inkLeft, inkRight } = (await measurerFor(document)).measure('Zapf', 5.7, '', 'ltr');
      expect(inkLeft).toBeCloseTo(edges[0], 6);
      expect(inkRight).toBeCloseTo(edges[1], 6);
      expect(document.log.texts).toHaveLength(2);
    });

    // Thin letters at a small size are grey all through: what "covered"
    // means is read from the column next to the edge, not taken as black.
    it('finds the edges of ink that is nowhere fully black', async () => {
      const measurer = await measurerFor(fakeDocument({ font: () => ({ advance: 200, ink: [10.25, 190.5] }), strength: 0.5 }));
      const { inkLeft, inkRight } = measurer.measure('Karl', 5.7, '', 'ltr');
      expect(inkLeft).toBeCloseTo(10.25 / SCALE, 2);
      expect(inkRight).toBeCloseTo(190.5 / SCALE, 2);
    });

    // The text is drawn 57 pixels in, so column 150 lies inside the ink.
    it.each([
      ['grey at its left end and black at its right', (column) => (column < 150 ? 0.5 : 1)],
      ['black at its left end and grey at its right', (column) => (column < 150 ? 1 : 0.5)],
    ])('reads each edge by the ink beside it, for ink %s', async (_, strength) => {
      const measurer = await measurerFor(fakeDocument({ font: () => ({ advance: 200, ink: [10.25, 190.5] }), strength }));
      const { inkLeft, inkRight } = measurer.measure('Karl', 5.7, '', 'ltr');
      expect(inkLeft).toBeCloseTo(10.25 / SCALE, 2);
      expect(inkRight).toBeCloseTo(190.5 / SCALE, 2);
    });

    it('gives up on ink that no canvas it tries can hold, and places by the advance', async () => {
      const document = fakeDocument({ font: () => ({ advance: 200, ink: [-1e6, 1e6] }) });
      expect((await measurerFor(document)).measure('wide', 5.7, '', 'ltr'))
        .toEqual({ advance: 10, inkLeft: 0, inkRight: 10, trusted: false });
      expect(document.log.texts).toHaveLength(4);
    });

    it('counts a text with no ink by its advance', async () => {
      const measurer = await measurerFor(fakeDocument({ font: plainFont }));
      expect(measurer.measure('   ', 4, '', 'ltr')).toEqual({ advance: 6, inkLeft: 0, inkRight: 6, trusted: true });
    });

    it('answers nothing wide for a text the font gives no width', async () => {
      const document = fakeDocument({ font: () => ({ advance: 0, ink: null }) });
      expect((await measurerFor(document)).measure(String.fromCodePoint(0x200B), 4, '', 'ltr'))
        .toEqual({ advance: 0, inkLeft: 0, inkRight: 0, trusted: true });
    });

    it('measures at the size asked for', async () => {
      const measurer = await measurerFor(fakeDocument({ font: plainFont }));
      expect(measurer.measure('Karl', 3.4, '', 'ltr').advance).toBeCloseTo(4 * 0.5 * 3.4, 10);
      expect(measurer.measure('Karl', 3.4, '', 'ltr').inkLeft).toBeCloseTo(0.34, 3);
    });
  });

  describe('when it sets the canvas up', () => {
    const setUp = async (lang, direction) => {
      const document = fakeDocument({ font: plainFont });
      (await measurerFor(document)).measure('Karl', 5.7, lang, direction);
      return document.log;
    };

    it('draws in the font of the builder at twenty pixels a unit', async () => {
      expect((await setUp('', 'ltr')).texts[0].font).toBe(`114px ${STACK}`);
    });

    it.each(['ltr', 'rtl'])('draws from the left end of the run in the direction %s', async (direction) => {
      const [drawn] = (await setUp('', direction)).texts;
      expect(drawn.direction).toBe(direction);
      expect(drawn.textAlign).toBe('left');
      expect(drawn.textBaseline).toBe('alphabetic');
    });

    it('leaves nothing that moves ink to what the page set', async () => {
      const [drawn] = (await setUp('', 'ltr')).texts;
      expect(drawn).toMatchObject({
        fontKerning: 'normal', letterSpacing: '0px', wordSpacing: '0px',
        fontStretch: 'normal', fontVariantCaps: 'normal', textRendering: 'auto',
      });
    });

    it('gives the canvas the language before it sizes it', async () => {
      const { canvases, texts } = await setUp('ja', 'ltr');
      expect(texts[0].lang).toBe('ja');
      expect(canvases[0].order.indexOf('lang')).toBe(0);
      expect(canvases[0].order).toContain('width');
    });

    it('gives the canvas no language where there is none', async () => {
      const { canvases } = await setUp('', 'ltr');
      expect(canvases[0].order).not.toContain('lang');
    });

    // The fake document can make an element and nothing else, so a canvas
    // that was attached anywhere would have failed every test of this file.
    it('makes one canvas for a read and asks the page for nothing else', async () => {
      const document = fakeDocument({ font: plainFont });
      (await measurerFor(document)).measure('Karl', 5.7, '', 'ltr');
      expect(document.createElement).toHaveBeenCalledExactlyOnceWith('canvas');
    });
  });

  describe('when the pixels cannot be trusted', () => {
    // Reading a canvas costs by its size, and the text is read once already.
    it('tests the canvas while it is small, however long the text is', async () => {
      const document = fakeDocument({ font: plainFont });
      (await measurerFor(document)).measure('a'.repeat(200), 5.7, '', 'ltr');
      expect(document.log.readSizes).toEqual([[32, 32], [document.log.texts[0].width, 217]]);
      expect(document.createElement).toHaveBeenCalledTimes(1);
    });

    it('places by the advance where a test rectangle comes back wrong', async () => {
      const document = fakeDocument({ font: plainFont, noise: true });
      expect((await measurerFor(document)).measure('Karl', 5, '', 'ltr'))
        .toEqual({ advance: 10, inkLeft: 0, inkRight: 10, trusted: false });
      expect(document.log.texts).toHaveLength(0);
    });

    it('places by the advance where reading the canvas is refused', async () => {
      const measurer = await measurerFor(fakeDocument({ font: plainFont, refuseRead: true }));
      expect(measurer.measure('Karl', 5, '', 'ltr')).toEqual({ advance: 10, inkLeft: 0, inkRight: 10, trusted: false });
    });
  });

  describe('when there is no canvas to measure on', () => {
    it('answers null where the browser gives no drawing context', async () => {
      const measurer = await measurerFor(fakeDocument({ font: plainFont, noContext: true }));
      expect(measurer.measure('Karl', 5, '', 'ltr')).toBeNull();
    });

    it('answers null where making the canvas throws', async () => {
      const document = fakeDocument({ font: plainFont });
      document.createElement = () => { throw new Error('no'); };
      expect((await measurerFor(document)).measure('Karl', 5, '', 'ltr')).toBeNull();
    });

    it.each([NaN, Infinity, -20])('answers null where the font gives the width %s, which is no length', async (advance) => {
      const measurer = await measurerFor(fakeDocument({ font: () => ({ advance, ink: null }) }));
      expect(measurer.measure('Karl', 5, '', 'ltr')).toBeNull();
    });
  });

  describe('when the same text is asked for again', () => {
    it('reads the canvas once for the same text, size, language and direction', async () => {
      const document = fakeDocument({ font: plainFont });
      const measurer = await measurerFor(document);
      const first = measurer.measure('Karl', 5.7, 'sv', 'ltr');
      expect(measurer.measure('Karl', 5.7, 'sv', 'ltr')).toEqual(first);
      expect(document.createElement).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['another text', ['Kar', 5.7, 'sv', 'ltr']],
      ['another size', ['Karl', 3.4, 'sv', 'ltr']],
      ['another language', ['Karl', 5.7, 'ja', 'ltr']],
      ['another direction', ['Karl', 5.7, 'sv', 'rtl']],
    ])('reads again for %s', async (_, second) => {
      const document = fakeDocument({ font: plainFont });
      const measurer = await measurerFor(document);
      measurer.measure('Karl', 5.7, 'sv', 'ltr');
      measurer.measure(...second);
      expect(document.createElement).toHaveBeenCalledTimes(2);
    });

    it('tells a text from one that only reads the same once joined to its language', async () => {
      const document = fakeDocument({ font: plainFont });
      const measurer = await measurerFor(document);
      expect(measurer.measure('b', 5, 'a', 'ltr').advance).toBe(2.5);
      expect(measurer.measure('ab', 5, '', 'ltr').advance).toBe(5);
    });

    it('remembers across the measurers of one page', async () => {
      const document = fakeDocument({ font: plainFont });
      const { deviceTextMeasurer } = await load(document);
      deviceTextMeasurer().measure('Karl', 5.7, '', 'ltr');
      deviceTextMeasurer().measure('Karl', 5.7, '', 'ltr');
      expect(document.createElement).toHaveBeenCalledTimes(1);
    });

    it('remembers a read that could not be trusted too', async () => {
      const document = fakeDocument({ font: plainFont, noise: true });
      const measurer = await measurerFor(document);
      measurer.measure('Karl', 5, '', 'ltr');
      measurer.measure('Karl', 5, '', 'ltr');
      expect(document.createElement).toHaveBeenCalledTimes(1);
    });

    it('does not remember that there was no canvas', async () => {
      const document = fakeDocument({ font: plainFont, noContext: true });
      const measurer = await measurerFor(document);
      measurer.measure('Karl', 5, '', 'ltr');
      measurer.measure('Karl', 5, '', 'ltr');
      expect(document.createElement).toHaveBeenCalledTimes(2);
    });
  });

  describe('when the page gets a font it was still loading', () => {
    const fontSet = () => {
      const listeners = [];
      return { listeners, addEventListener: vi.fn((name, listener) => listeners.push({ name, listener })) };
    };

    it('forgets what it measured, so the next picture is measured in the new font', async () => {
      const fonts = fontSet();
      const document = fakeDocument({ font: plainFont, fonts });
      const { deviceTextMeasurer } = await load(document);
      deviceTextMeasurer().measure('Karl', 5.7, '', 'ltr');
      expect(fonts.listeners.map(({ name }) => name)).toEqual(['loading', 'loadingdone']);
      fonts.listeners.find(({ name }) => name === 'loadingdone').listener();
      deviceTextMeasurer().measure('Karl', 5.7, '', 'ltr');
      expect(document.createElement).toHaveBeenCalledTimes(2);
    });

    it('forgets when the page starts to load a font too', async () => {
      const fonts = fontSet();
      const document = fakeDocument({ font: plainFont, fonts });
      const { deviceTextMeasurer } = await load(document);
      deviceTextMeasurer().measure('Karl', 5.7, '', 'ltr');
      fonts.listeners.find(({ name }) => name === 'loading').listener();
      deviceTextMeasurer().measure('Karl', 5.7, '', 'ltr');
      expect(document.createElement).toHaveBeenCalledTimes(2);
    });

    it('listens once for each however many measurers are made', async () => {
      const fonts = fontSet();
      const { deviceTextMeasurer } = await load(fakeDocument({ font: plainFont, fonts }));
      deviceTextMeasurer();
      deviceTextMeasurer();
      expect(fonts.addEventListener).toHaveBeenCalledTimes(2);
    });

    // One engine never says that its fonts finished loading, so the fonts
    // that have arrived are counted before each picture as well.
    describe('and never says that it finished', () => {
      const countedFontSet = (faces) => ({ addEventListener: () => {}, [Symbol.iterator]: () => faces[Symbol.iterator]() });
      const readsAfter = async (faces, change) => {
        const document = fakeDocument({ font: plainFont, fonts: countedFontSet(faces) });
        const { deviceTextMeasurer } = await load(document);
        deviceTextMeasurer().measure('Karl', 5.7, '', 'ltr');
        change();
        deviceTextMeasurer().measure('Karl', 5.7, '', 'ltr');
        return document.createElement.mock.calls.length;
      };

      it('measures again once a font that was loading has arrived', async () => {
        const faces = [{ status: 'loaded' }, { status: 'loading' }];
        expect(await readsAfter(faces, () => { faces[1].status = 'loaded'; })).toBe(2);
      });

      it('measures again when the page has a font more or a font less', async () => {
        const more = [{ status: 'loaded' }];
        expect(await readsAfter(more, () => more.push({ status: 'unloaded' }))).toBe(2);
        const less = [{ status: 'loaded' }, { status: 'error' }];
        expect(await readsAfter(less, () => less.pop())).toBe(2);
      });

      it('remembers while the fonts of the page stay as they were', async () => {
        const faces = [{ status: 'loaded' }, { status: 'loading' }];
        expect(await readsAfter(faces, () => {})).toBe(1);
      });

      it('measures all the same on a page whose fonts cannot be counted', async () => {
        const fonts = { addEventListener: () => {}, [Symbol.iterator]: () => { throw new Error('no'); } };
        const document = fakeDocument({ font: plainFont, fonts });
        const { deviceTextMeasurer } = await load(document);
        expect(deviceTextMeasurer().measure('Karl', 5, '', 'ltr').advance).toBe(10);
        deviceTextMeasurer().measure('Karl', 5, '', 'ltr');
        expect(document.createElement).toHaveBeenCalledTimes(1);
      });
    });

    it('measures all the same on a page that cannot be listened to', async () => {
      const document = fakeDocument({ font: plainFont, fonts: { addEventListener: () => { throw new Error('no'); } } });
      expect((await measurerFor(document)).measure('Karl', 5, '', 'ltr').advance).toBe(10);
    });
  });

  describe('when it has measured very many texts', () => {
    it('keeps two thousand answers', async () => {
      expect((await load(fakeDocument({ font: plainFont }))).MEASURE_MEMORY_LIMIT).toBe(2000);
    });

    it('starts its memory over instead of growing without end', async () => {
      const document = fakeDocument({ font: plainFont });
      const { deviceTextMeasurer, MEASURE_MEMORY_LIMIT } = await load(document);
      const measurer = deviceTextMeasurer();
      measurer.measure('first', 1, '', 'ltr');
      for (let index = 1; index < MEASURE_MEMORY_LIMIT; index += 1) measurer.measure(`t${index}`, 1, '', 'ltr');
      measurer.measure('first', 1, '', 'ltr');
      expect(document.createElement).toHaveBeenCalledTimes(MEASURE_MEMORY_LIMIT);
      measurer.measure('one more', 1, '', 'ltr');
      measurer.measure('first', 1, '', 'ltr');
      expect(document.createElement).toHaveBeenCalledTimes(MEASURE_MEMORY_LIMIT + 2);
    });
  });
});

describe('textDirection', () => {
  const char = String.fromCodePoint;
  const hebrew = char(0x05E9, 0x05DC, 0x05D5, 0x05DD);
  const arabic = char(0x0645, 0x0631, 0x062D, 0x0628, 0x0627);

  it.each([
    ['Karl', 'ltr'], ['', 'ltr'], ['123 !?', 'ltr'], [char(0x0393, 0x03B5), 'ltr'], [char(0x65E5, 0x672C), 'ltr'],
    [hebrew, 'rtl'], [arabic, 'rtl'], [`${arabic}!`, 'rtl'], [`abc ${arabic}`, 'ltr'], [`${arabic} abc`, 'rtl'],
    [`123 ${hebrew}`, 'rtl'], [`Karl (${hebrew})`, 'ltr'], [`(${hebrew}) Karl`, 'rtl'],
    // Arabic-Indic digits and a Hebrew point are not letters: the next letter decides.
    [`${char(0x0661, 0x0662)} abc`, 'ltr'], [`${char(0x05B0)}abc`, 'ltr'],
    // The first and the last letter of each range of right-to-left scripts.
    [char(0x05D0), 'rtl'], [char(0x0710), 'rtl'], [char(0x07A0), 'rtl'], [char(0x07CA), 'rtl'], [char(0x08C7), 'rtl'],
    [char(0xFB1D), 'rtl'], [char(0xFDFB), 'rtl'], [char(0xFE70), 'rtl'], [char(0xFEFC), 'rtl'],
    [char(0x10800), 'rtl'], [char(0x10FE0), 'rtl'], [char(0x1E800), 'rtl'], [char(0x1EE00), 'rtl'],
    // The nearest letter outside each range.
    [char(0x0587), 'ltr'], [char(0x0904), 'ltr'], [char(0xFB17), 'ltr'], [char(0xFF21), 'ltr'],
    [char(0x10780), 'ltr'], [char(0x11003), 'ltr'], [char(0x1E7E0), 'ltr'],
    // The two marks an author sets a direction with.
    [`${char(0x200F)}abc`, 'rtl'], [`${char(0x200E)}${hebrew}`, 'ltr'],
  ])('reads %j as %s', (text, direction) => {
    expect(textDirectionOf(text)).toBe(direction);
  });
});

describe('asXmlText', () => {
  const char = String.fromCodePoint;
  const REPLACED = char(0xFFFD);

  it.each([
    ['Karl & <b>', 'Karl & <b>'],
    [`a${char(0x9)}b${char(0xA)}c${char(0xD)}d`, `a${char(0x9)}b${char(0xA)}c${char(0xD)}d`],
    [`a${char(0x0)}b`, `a${REPLACED}b`], [`a${char(0x8)}b`, `a${REPLACED}b`], [`a${char(0xB)}b`, `a${REPLACED}b`],
    [`a${char(0xC)}b`, `a${REPLACED}b`], [`a${char(0xE)}b`, `a${REPLACED}b`], [`a${char(0x1F)}b`, `a${REPLACED}b`],
    [`a${char(0x20)}b`, 'a b'], [char(0xD7FF), char(0xD7FF)], [char(0xE000), char(0xE000)],
    [char(0xFFFD), REPLACED], [char(0xFFFE), REPLACED], [char(0xFFFF), REPLACED],
    [char(0x10000), char(0x10000)], [char(0x1F600), char(0x1F600)], [char(0x10FFFF), char(0x10FFFF)],
  ])('writes %j as %j', (text, written) => {
    expect(asXml(text)).toBe(written);
  });

  it('replaces half of a pair that lost its other half, and keeps a whole pair', () => {
    const high = String.fromCharCode(0xD83D);
    const low = String.fromCharCode(0xDE00);
    expect(asXml(`a${high}b`)).toBe(`a${REPLACED}b`);
    expect(asXml(`a${low}b`)).toBe(`a${REPLACED}b`);
    expect(asXml(`${low}${high}`)).toBe(`${REPLACED}${REPLACED}`);
    expect(asXml(`${high}${low}`)).toBe(`${high}${low}`);
  });
});

describe('deviceTextElement', () => {
  const STYLE_BEFORE_DIRECTION = `font-family:${STACK};font-size:5.7px;font-style:normal;font-weight:400;font-stretch:100%;font-size-adjust:none;font-kerning:normal;font-variant:normal;font-feature-settings:normal;font-variation-settings:normal;font-optical-sizing:auto;letter-spacing:0;word-spacing:0;text-transform:none;text-indent:0;text-rendering:auto;text-anchor:start;dominant-baseline:alphabetic;`;
  const STYLE_AFTER_DIRECTION = ';unicode-bidi:normal;writing-mode:horizontal-tb;alignment-baseline:baseline;baseline-shift:0;white-space:pre;-webkit-text-security:none;text-emphasis-style:none';
  const base = { text: 'Karl', x: 10, y: 16, size: 5.7, lang: '', direction: 'ltr', advance: 10.1357, fill: '#000000' };

  it('writes a text from the left end of its run, with everything that moves ink pinned on it', () => {
    expect(element(base)).toBe(
      '<text x="10" y="16" fill="#000000" stroke="none" xml:space="preserve" lang="" xml:lang=""'
      + ` style="${STYLE_BEFORE_DIRECTION}direction:ltr${STYLE_AFTER_DIRECTION}">Karl</text>`,
    );
  });

  it('writes a right-to-left text from the right end of its run', () => {
    const written = element({ ...base, direction: 'rtl' });
    expect(written).toContain('<text x="20.1357" y="16"');
    expect(written).toContain('text-anchor:start;dominant-baseline:alphabetic;direction:rtl;');
  });

  it('writes the language twice, as HTML and as XML read it', () => {
    expect(element({ ...base, lang: 'ja' })).toContain(' lang="ja" xml:lang="ja" ');
  });

  it('writes the size the text was measured at', () => {
    expect(element({ ...base, size: 3.4 })).toContain(';font-size:3.4px;');
  });

  it('writes its numbers with four decimals at most', () => {
    const written = element({ ...base, x: 1.23456789, y: 16.000049, size: 3.33333333, advance: 7.000051 });
    expect(written).toContain('<text x="1.2346" y="16" ');
    expect(written).toContain(';font-size:3.3333px;');
    expect(element({ ...base, x: 1.23456789, advance: 7.000051, direction: 'rtl' })).toContain('<text x="8.2346" ');
  });

  it('writes the characters XML reads as markup as text', () => {
    expect(element({ ...base, text: 'a<b>&"c\'' })).toContain('>a&lt;b&gt;&amp;&quot;c&#39;</text>');
  });

  it('writes a language that holds markup as text', () => {
    expect(element({ ...base, lang: 'a"b' })).toContain(' lang="a&quot;b" xml:lang="a&quot;b" ');
  });

  it('writes a language that holds what XML cannot hold with the replacement character', () => {
    const replaced = `a${String.fromCodePoint(0xFFFD)}b`;
    expect(element({ ...base, lang: `a${String.fromCodePoint(0)}b` })).toContain(` lang="${replaced}" xml:lang="${replaced}" `);
  });

  it('keeps the spaces of the text as they are', () => {
    expect(element({ ...base, text: '  a  b  ' })).toContain('>  a  b  </text>');
  });

  // regression: Safari takes the length a text has, for `textLength`, from
  // the width of each letter alone, and draws the text with the pairs its
  // font kerns. A kerned text that stated its measured length was shrunk a
  // second time there: "Việt Nam" by 0.1 of a unit, "AVAVAVệ" by 1.9
  // (Safari 27.2 on macOS and 26.2 on iOS, 2026-12-04).
  it.each([
    ['a text with a length', base.advance],
    ['a text with none', 0],
  ])('states no length for %s, so no browser stretches or shrinks what it measured', (name, advance) => {
    const written = element({ ...base, advance });
    expect(written).not.toContain('textLength');
    expect(written).not.toContain('lengthAdjust');
    expect(written).toContain(' xml:space="preserve" lang="" ');
  });

  it('is filled only, unless it is given a line width to be drawn with too', () => {
    expect(element(base)).toContain(' fill="#000000" stroke="none" ');
    expect(element({ ...base, fill: 'red', outline: 0.5 })).toContain(' fill="red" stroke-width="0.5" ');
    expect(element({ ...base, outline: 0.5 })).not.toContain('stroke="none"');
    expect(element({ ...base, outline: 0 })).toContain(' stroke="none" ');
  });
});

describe('deviceRunMeasurer', () => {
  const hebrew = String.fromCodePoint(0x05E9, 0x05DC, 0x05D5, 0x05DD);

  it('is null where the program is not a browser that lays out SVG text', async () => {
    const { deviceRunMeasurer } = await load(fakeDocument({ font: plainFont }), null);
    expect(deviceRunMeasurer()).toBeNull();
  });

  it('answers where a run lies, with the text, language and direction it was measured in', async () => {
    const { deviceRunMeasurer } = await load(fakeDocument({ font: plainFont, lang: 'sv' }));
    expect(deviceRunMeasurer()('Karl', 5)).toEqual({
      text: 'Karl', lang: 'sv', direction: 'ltr', advance: 10, inkLeft: expect.closeTo(0.5, 3), inkRight: expect.closeTo(9.5, 3), trusted: true,
    });
  });

  it('measures in the language of the page', async () => {
    const document = fakeDocument({ font: plainFont, lang: 'ja' });
    (await load(document)).deviceRunMeasurer()('Karl', 5);
    expect(document.log.texts[0].lang).toBe('ja');
  });

  it('measures a run in the direction of its first letter', async () => {
    const document = fakeDocument({ font: plainFont });
    const answer = (await load(document)).deviceRunMeasurer()(`${hebrew} Karl`, 5);
    expect(answer.direction).toBe('rtl');
    expect(document.log.texts[0].direction).toBe('rtl');
  });

  it('measures the text as a picture can hold it, and says so', async () => {
    const document = fakeDocument({ font: plainFont });
    const answer = (await load(document)).deviceRunMeasurer()(`a${String.fromCodePoint(0x1)}b`, 5);
    expect(answer.text).toBe(`a${String.fromCodePoint(0xFFFD)}b`);
    expect(document.log.texts[0].text).toBe(answer.text);
  });

  it('answers null for a run it has no canvas to measure on', async () => {
    const { deviceRunMeasurer } = await load(fakeDocument({ font: plainFont, noContext: true }));
    expect(deviceRunMeasurer()('Karl', 5)).toBeNull();
  });

  describe('when asked for the length of a part of a run', () => {
    // The canvas a length was measured on, and its context as it was left.
    const lengthCanvas = (document) => {
      const canvas = document.createElement.mock.results[0].value;
      return { canvas, context: canvas.getContext() };
    };

    it('answers the font\'s own width of the part, in grid units', async () => {
      const { deviceRunMeasurer } = await load(fakeDocument({ font: plainFont }));
      expect(deviceRunMeasurer().advanceOf('Ka', 5, 'ltr')).toBe(5);
    });

    it('reads no pixel for it', async () => {
      const document = fakeDocument({ font: plainFont });
      (await load(document)).deviceRunMeasurer().advanceOf('Ka', 5, 'ltr');
      expect(document.log.reads).toBe(0);
      expect(document.log.texts).toEqual([]);
    });

    it('measures at the size a run is measured at, in the font a run is drawn in', async () => {
      const document = fakeDocument({ font: plainFont });
      (await load(document)).deviceRunMeasurer().advanceOf('Ka', 5, 'ltr');
      expect(lengthCanvas(document).context.font).toBe(`${5 * SCALE}px ${STACK}`);
    });

    it('measures in the direction it is given, which is the run\'s and not the part\'s', async () => {
      const document = fakeDocument({ font: plainFont });
      (await load(document)).deviceRunMeasurer().advanceOf('Ka', 5, 'rtl');
      expect(lengthCanvas(document).context.direction).toBe('rtl');
    });

    it('measures in the language of the page', async () => {
      const document = fakeDocument({ font: plainFont, lang: 'ja' });
      (await load(document)).deviceRunMeasurer().advanceOf('Ka', 5, 'ltr');
      expect(lengthCanvas(document).canvas.lang).toBe('ja');
    });

    it('sets the canvas up with no letter spacing and the font\'s kerning, as a run is measured', async () => {
      const document = fakeDocument({ font: plainFont });
      (await load(document)).deviceRunMeasurer().advanceOf('Ka', 5, 'ltr');
      expect(lengthCanvas(document).context).toMatchObject({ letterSpacing: '0px', wordSpacing: '0px', fontKerning: 'normal' });
    });

    it('measures the part as a picture can hold it', async () => {
      const seen = [];
      const font = (text, em) => { seen.push(text); return plainFont(text, em); };
      (await load(fakeDocument({ font }))).deviceRunMeasurer().advanceOf(`a${String.fromCodePoint(0x1)}`, 5, 'ltr');
      expect(seen).toEqual([`a${String.fromCodePoint(0xFFFD)}`]);
    });

    it('measures every part on one canvas', async () => {
      const document = fakeDocument({ font: plainFont });
      const measurer = (await load(document)).deviceRunMeasurer();
      measurer.advanceOf('K', 5, 'ltr');
      measurer.advanceOf('Ka', 5, 'ltr');
      expect(document.createElement).toHaveBeenCalledTimes(1);
    });

    it('measures a part once however often it is asked for', async () => {
      const seen = [];
      const font = (text, em) => { seen.push(text); return plainFont(text, em); };
      const measurer = (await load(fakeDocument({ font }))).deviceRunMeasurer();
      measurer.advanceOf('Ka', 5, 'ltr');
      expect(measurer.advanceOf('Ka', 5, 'ltr')).toBe(5);
      expect(seen).toEqual(['Ka']);
    });

    it.each([
      ['another size', ['Ka', 3, 'ltr'], 3],
      ['another direction', ['Ka', 5, 'rtl'], 5],
    ])('measures again for %s', async (_, second, length) => {
      const seen = [];
      const font = (text, em) => { seen.push(text); return plainFont(text, em); };
      const measurer = (await load(fakeDocument({ font }))).deviceRunMeasurer();
      measurer.advanceOf('Ka', 5, 'ltr');
      expect(measurer.advanceOf(...second)).toBe(length);
      expect(seen).toHaveLength(2);
    });

    it('does not take the length of a part for the measure of a run of the same text', async () => {
      const document = fakeDocument({ font: plainFont });
      const measurer = (await load(document)).deviceRunMeasurer();
      measurer.advanceOf('Karl', 5, 'ltr');
      expect(measurer('Karl', 5)).toMatchObject({ advance: 10, trusted: true, inkLeft: expect.closeTo(0.5, 3) });
    });

    it('forgets a length when the page gets a font', async () => {
      const seen = [];
      const font = (text, em) => { seen.push(text); return plainFont(text, em); };
      const listeners = [];
      const fonts = { addEventListener: (name, listener) => listeners.push({ name, listener }) };
      const measurer = (await load(fakeDocument({ font, fonts }))).deviceRunMeasurer();
      measurer.advanceOf('Ka', 5, 'ltr');
      listeners.find(({ name }) => name === 'loadingdone').listener();
      measurer.advanceOf('Ka', 5, 'ltr');
      expect(seen).toEqual(['Ka', 'Ka']);
    });

    // pins the limit on the lengths kept: without it they grow without end
    it('starts its memory over once it has kept as many lengths as it keeps answers', async () => {
      const seen = [];
      const font = (text, em) => { seen.push(text); return plainFont(text, em); };
      const { deviceRunMeasurer, MEASURE_MEMORY_LIMIT } = await load(fakeDocument({ font }));
      const measurer = deviceRunMeasurer();
      measurer.advanceOf('first', 5, 'ltr');
      for (let index = 1; index < MEASURE_MEMORY_LIMIT; index += 1) measurer.advanceOf(`t${index}`, 5, 'ltr');
      measurer.advanceOf('first', 5, 'ltr');
      expect(seen).toHaveLength(MEASURE_MEMORY_LIMIT);
      measurer.advanceOf('one more', 5, 'ltr');
      measurer.advanceOf('first', 5, 'ltr');
      expect(seen).toHaveLength(MEASURE_MEMORY_LIMIT + 2);
    });

    it('answers null where there is no canvas to measure on', async () => {
      const { deviceRunMeasurer } = await load(fakeDocument({ font: plainFont, noContext: true }));
      expect(deviceRunMeasurer().advanceOf('Ka', 5, 'ltr')).toBeNull();
    });

    it('measures again once the page is in another language', async () => {
      const seen = [];
      const font = (text, em) => { seen.push(text); return plainFont(text, em); };
      const document = fakeDocument({ font, lang: 'sv' });
      const { deviceRunMeasurer } = await load(document);
      deviceRunMeasurer().advanceOf('Ka', 5, 'ltr');
      document.documentElement.lang = 'ja';
      deviceRunMeasurer().advanceOf('Ka', 5, 'ltr');
      expect(seen).toEqual(['Ka', 'Ka']);
    });

    it('answers null for a length under zero', async () => {
      const font = () => ({ advance: -40, ink: null });
      expect((await load(fakeDocument({ font }))).deviceRunMeasurer().advanceOf('Ka', 5, 'ltr')).toBeNull();
    });

    it('answers null for a length that is no number', async () => {
      const font = () => ({ advance: NaN, ink: null });
      expect((await load(fakeDocument({ font }))).deviceRunMeasurer().advanceOf('Ka', 5, 'ltr')).toBeNull();
    });
  });
});

// The three helpers that need no document, loaded once.
const { textDirection: textDirectionOf, asXmlText: asXml, deviceTextElement: element } = await import('../src/lib/bliss-text-measure.js');
