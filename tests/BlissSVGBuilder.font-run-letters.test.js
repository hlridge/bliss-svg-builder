import { describe, it, expect, vi, afterEach } from 'vitest';
import { BlissSVGBuilder } from '../src/lib/bliss-svg-builder.js';
import { deviceTextElement } from '../src/lib/bliss-text-measure.js';
import { TEXT_EM_SIZE, WARNING_CODES } from '../src/lib/bliss-constants.js';
import { letterBoxCuts } from '../src/external-font-data/liberation-sans-svg-path-data.js';

/**
 * Pins that a text with a letter that has no built-in shape is one character
 * for each letter, whatever draws it, and that a run a font draws is drawn
 * once while each letter character holds its own place.
 *
 * Covers:
 * - The tree: one character a letter, however the text was written, with
 *   nothing to draw it, with a text drawer and where the device measures.
 * - One source for a whole run: a letter with a built-in shape is drawn by
 *   the font that draws its neighbour.
 * - The places: each letter's box from the font's measure, a run from right
 *   to left (also in its word's width and in what its last letter reports),
 *   what stands beside a run, kerning written between two letters, a letter
 *   that an indicator reaches past.
 * - What a run is: it ends at a symbol, at a character with a second base
 *   part and at a mark written apart from its base, and not at a character
 *   that was emptied.
 * - The drawing: once for neighbouring letters with nothing of their own; a
 *   letter apart where it holds an option (on the character or on its part)
 *   or an indicator, or is moved by an x or to a height of its own.
 * - One source for a run nothing draws whole: the device is not asked for a
 *   letter of it.
 * - Each letter's own bottom in a run a font draws.
 * - A letter a font draws that stands in no run (a later part, the letter of
 *   a character with a second base part): its box is the font's, as where it
 *   is a character.
 * - A letter with an attribute of its own (a link, an id, an opacity, a
 *   class) is drawn apart, inside what the attribute writes around it; a
 *   letter moved left by an x of its own is drawn apart from the letters
 *   after it, which stay.
 * - A letter drawn apart that the drawer draws in the run and not alone is
 *   reported as the box it is drawn as.
 * - The reports and the saves of such a text.
 *
 * Does NOT cover:
 * - Where the run routine puts each letter, see
 *   `bliss-text-run.letter-places.test.js`. The drawer and the device here
 *   are fakes that give every letter the same room.
 * - A text whose letters are all built in, see
 *   `BlissSVGBuilder.text-letters.test.js`.
 * - `letter-space` on a run a font draws.
 * - Real browsers, see `tests/browser/`.
 */

const device = vi.hoisted(() => ({ measurer: null }));
vi.mock('../src/lib/bliss-text-measure.js', async (importOriginal) => ({
  ...(await importOriginal()),
  deviceRunMeasurer: () => device.measurer,
}));

const CUT = letterBoxCuts / 2;
const ROOM = 2;
const BOX = ROOM - letterBoxCuts;

// A font that gives every letter a room of 2 and draws it as a bar 1.5 wide,
// 0.25 into its room.
const barDrawer = vi.fn((text) => ({
  path: [...text].map((_, index) => `M${index * ROOM + 0.25},0h1.5v-4h-1.5z`).join(''),
  advance: [...text].length * ROOM,
}));
const barDevice = () => Object.assign(
  vi.fn((run) => ({
    text: run, lang: 'el', direction: 'ltr', trusted: true,
    advance: [...run].length * ROOM, inkLeft: 0.25, inkRight: [...run].length * ROOM - 0.25,
  })),
  { advanceOf: vi.fn((part) => [...part].length * ROOM) },
);

const drawn = (input) => {
  BlissSVGBuilder.setTextDrawer(barDrawer);
  return new BlissSVGBuilder(input);
};
const measured = (input) => {
  device.measurer = barDevice();
  return new BlissSVGBuilder(input);
};
const charactersOf = (builder) => builder.elements.children[0].children;
const lettersOf = (builder) => charactersOf(builder).map((character) => character.char);
const placesOf = (builder) => charactersOf(builder).map((character) => [character.x, character.width]);
const filledPathsOf = (builder) => builder.svgCode.match(/<path [^>]*fill="[^"]*"[^>]*>/g) ?? [];
const barStartsOf = (path) => [...path.matchAll(/M(-?[\d.]+),/g)].map((match) => Number(match[1]));
const codesOf = (builder) => builder.warnings.map((warning) => warning.code);
const textsOf = (builder) => [...builder.svgCode.matchAll(/<text [^>]*>([^<]*)<\/text>/g)].map((match) => match[1]);
// The texts written inside the element that `opening` starts.
const textsInside = (builder, opening) => {
  const inside = builder.svgCode.split(opening)[1].split(/<\/[ga]>/)[0];
  return [...inside.matchAll(/<text [^>]*>([^<]*)<\/text>/g)].map((match) => match[1]);
};
const textAt = (text, x, more = {}) => deviceTextElement({
  text, x, y: 16, size: TEXT_EM_SIZE, lang: 'el', direction: 'ltr', advance: [...text].length * ROOM, fill: '#000000', ...more,
});

const expectPlaces = (builder, places) => {
  const actual = placesOf(builder);
  expect(actual).toHaveLength(places.length);
  places.forEach(([x, width], index) => {
    expect(actual[index][0]).toBeCloseTo(x, 4);
    expect(actual[index][1]).toBeCloseTo(width, 4);
  });
};

afterEach(() => {
  device.measurer = null;
  BlissSVGBuilder.setTextDrawer(null);
  barDrawer.mockClear();
});

describe('BlissSVGBuilder font run letters', () => {
  describe('when nothing can draw a letter of the text', () => {
    it('makes one character for each letter', () => {
      expect(lettersOf(new BlissSVGBuilder('!λμ!'))).toEqual(['λ', 'μ']);
      expect(lettersOf(new BlissSVGBuilder('!Kλ!'))).toEqual(['K', 'λ']);
      expect(lettersOf(new BlissSVGBuilder('!K λ!'))).toEqual(['K', ' ', 'λ']);
    });

    it('makes each a letter character: a text, with no code name', () => {
      const [first, second] = charactersOf(new BlissSVGBuilder('!λμ!'));
      expect([first.isText, first.isExternalGlyph, first.codeName]).toEqual([true, true, '']);
      expect([second.isText, second.isExternalGlyph, second.codeName]).toEqual([true, true, '']);
    });

    it('reads an X run as the same letters', () => {
      expect(lettersOf(new BlissSVGBuilder('Xλμ'))).toEqual(['λ', 'μ']);
      expect(lettersOf(new BlissSVGBuilder('XK/Xλ'))).toEqual(['K', 'λ']);
    });

    it('builds the same picture and saves however the text was written', () => {
      const whole = new BlissSVGBuilder('!Kλμ!');
      for (const written of ['!K!/!λ!/!μ!', '!Kλ!/!μ!', 'XKλμ']) {
        const other = new BlissSVGBuilder(written);
        expect(other.svgCode).toBe(whole.svgCode);
        expect(other.toString()).toBe('!Kλμ!');
        expect(other.toJSON()).toEqual(whole.toJSON());
      }
    });

    it('draws a letter with a shape by it and the other as a box, box to box', () => {
      const builder = new BlissSVGBuilder('!Kλ!');
      const [k] = placesOf(new BlissSVGBuilder('!K!'));
      expectPlaces(builder, [[0, k[1]], [k[1] + letterBoxCuts, 2]]);
      expect(filledPathsOf(builder)).toHaveLength(1);
    });

    // pins that a built-in letter of such a run is drawn by the writer of a
    // letter: K ends on the baseline, the box reaches under it
    it('gives a built-in letter of the run the bottom it has alone', () => {
      const [k, lambda] = charactersOf(new BlissSVGBuilder('!Kλ!'));
      expect([k.bounds.maxY, lambda.bounds.maxY]).toEqual([16, 17.18]);
    });

    it('reports the missing shapes once, for the run', () => {
      for (const written of ['!Kλμ!', '!K!/!λ!/!μ!']) {
        const { warnings } = new BlissSVGBuilder(written);
        expect(warnings.map((warning) => [warning.code, warning.source]))
          .toEqual([[WARNING_CODES.MISSING_LETTER_SHAPES, '!Kλμ!']]);
      }
    });

    it('refuses the text where a part stands, as the word it is', () => {
      expect(codesOf(new BlissSVGBuilder('!Kλ!;B81'))).toEqual([WARNING_CODES.WORD_AS_PART]);
      expect(codesOf(new BlissSVGBuilder('H;!λμ!'))).toEqual([WARNING_CODES.WORD_AS_PART]);
      expect(codesOf(new BlissSVGBuilder('XKλ;B81'))).toEqual([WARNING_CODES.WORD_AS_PART]);
    });

    it('still takes one such letter as a part', () => {
      expect(codesOf(new BlissSVGBuilder('H;!λ!'))).toEqual([WARNING_CODES.MISSING_LETTER_SHAPES]);
      expect(codesOf(new BlissSVGBuilder('!λ!;B81'))).toEqual([WARNING_CODES.MISSING_LETTER_SHAPES]);
    });

    it('puts what is written around the text where it acts on letters', () => {
      const red = new BlissSVGBuilder('[color=red]!Kλ!').toJSON().groups[0].glyphs;
      expect(red.map((glyph) => glyph.options)).toEqual([{ color: 'red' }, { color: 'red' }]);
      const head = new BlissSVGBuilder('!Kλ!^').toJSON().groups[0].glyphs;
      expect(head.map((glyph) => glyph.isHeadGlyph)).toEqual([undefined, true]);
      expect(new BlissSVGBuilder('!Kλ!:2,3').toString()).toBe('!K!:2,3/!λ!:,3');
    });

    it('saves one character a letter and reads its saves back as the same picture', () => {
      const builder = new BlissSVGBuilder('!K!/[color=red]!λ!/!μν!');
      expect(builder.toString()).toBe('!K!/[color=red]!λ!/!μν!');
      const saved = builder.toJSON();
      expect(saved.groups[0].glyphs.map((glyph) => glyph.parts[0].text)).toEqual(['K', 'λ', 'μ', 'ν']);
      expect(new BlissSVGBuilder(saved).svgCode).toBe(builder.svgCode);
      expect(new BlissSVGBuilder(builder.toString()).svgCode).toBe(builder.svgCode);
    });

    it('reads an object that holds the whole text in one part as its letters', () => {
      const whole = new BlissSVGBuilder({ groups: [{ glyphs: [{ parts: [{ text: 'Kλ' }] }] }] });
      expect(lettersOf(whole)).toEqual(['K', 'λ']);
      expect(whole.svgCode).toBe(new BlissSVGBuilder('!Kλ!').svgCode);
    });
  });

  describe('when a text drawer draws the run', () => {
    it('makes one character for each letter, each at the place the font gives it', () => {
      const builder = drawn('!λμν!');
      expect(lettersOf(builder)).toEqual(['λ', 'μ', 'ν']);
      expectPlaces(builder, [[0, BOX], [ROOM, BOX], [2 * ROOM, BOX]]);
      expect(builder.warnings).toEqual([]);
    });

    it('draws the run once, from where the box of its first letter starts less the cut', () => {
      const paths = filledPathsOf(drawn('!λμν!'));
      expect(paths).toHaveLength(1);
      const starts = barStartsOf(paths[0]);
      expect(starts).toHaveLength(3);
      [0.25, 2.25, 4.25].forEach((start, index) => expect(starts[index]).toBeCloseTo(start - CUT, 4));
    });

    it('draws a letter with a built-in shape by the font that draws its neighbour', () => {
      const whole = drawn('!Kλ!');
      expect(barDrawer.mock.calls.map(([text]) => text)).toContain('Kλ');
      expectPlaces(whole, [[0, BOX], [ROOM, BOX]]);
      expect(barStartsOf(filledPathsOf(whole)[0])).toHaveLength(2);
      expect(drawn('!K!/!λ!').svgCode).toBe(whole.svgCode);
      expect(drawn('XK/Xλ').svgCode).toBe(whole.svgCode);
    });

    it('draws a letter with something of its own apart, at its place in the run', () => {
      const builder = drawn('!K!/[color=red]!λ!/!μν!');
      expectPlaces(builder, [[0, BOX], [ROOM, BOX], [2 * ROOM, BOX], [3 * ROOM, BOX]]);
      const paths = filledPathsOf(builder);
      expect(paths.map((path) => path.match(/fill="([^"]*)"/)[1])).toEqual(['#000000', 'red', '#000000']);
      expect(paths.map((path) => barStartsOf(path).length)).toEqual([1, 1, 2]);
      [0.25, 2.25, 4.25].forEach((start, index) => expect(barStartsOf(paths[index])[0]).toBeCloseTo(start - CUT, 4));
      expect(barDrawer.mock.calls.map(([text]) => text)).toEqual(expect.arrayContaining(['Kλμν', 'K', 'λ', 'μν']));
    });

    it('draws a letter with an attribute of its own apart, inside what that writes around it', () => {
      const builder = drawn('!K!/[id=one]!λ!/!μν!');
      const inside = builder.svgCode.split('<g id="one">')[1].split('</g>')[0];
      expect(barStartsOf(inside)).toHaveLength(1);
      expect(barStartsOf(inside)[0]).toBeCloseTo(ROOM + 0.25 - CUT, 4);
      expect(filledPathsOf(builder).map((path) => barStartsOf(path).length)).toEqual([1, 1, 2]);
    });

    // note: an x under zero moves a letter's ink and nothing else, as it does for a built-in letter
    it('draws a letter moved left by an x of its own apart from the letters after it, which stay', () => {
      const builder = drawn('[x=-2]!λ!/!μν!');
      expectPlaces(builder, [[0, BOX], [ROOM, BOX], [2 * ROOM, BOX]]);
      const starts = filledPathsOf(builder).flatMap(barStartsOf);
      expect(starts).toHaveLength(3);
      [0.25 - 2, 2.25, 4.25].forEach((start, index) => expect(starts[index]).toBeCloseTo(start - CUT, 4));
    });

    it('reports a letter drawn apart that the drawer draws in the run and not alone, once', () => {
      BlissSVGBuilder.setTextDrawer((text) => (text === 'λ' ? null : barDrawer(text)));
      const builder = new BlissSVGBuilder('!K!/[color=red]!λ!/!μν!');
      expect(builder.svgCode).toBe(builder.svgCode);
      expect(builder.warnings).toEqual([{
        code: WARNING_CODES.MISSING_LETTER_SHAPES,
        message: 'No letter shape for "λ" in an inline text: each is drawn as an empty box.',
        source: '!Kλμν!',
      }]);
    });

    it('reports nothing for a letter drawn apart that the drawer draws alone', () => {
      expect(drawn('!K!/[color=red]!λ!/!μν!').warnings).toEqual([]);
    });

    it('ends the run at a symbol between two letters', () => {
      const builder = drawn('!λ!/B313/!μ!');
      const asked = barDrawer.mock.calls.map(([text]) => text);
      expect(asked).toEqual(expect.arrayContaining(['λ', 'μ']));
      expect(asked).not.toContain('λμ');
      expectPlaces(builder, [[0, BOX], [BOX + 2, 8], [BOX + 2 + 8 + 2, BOX]]);
    });

    it('stands a character gap from a symbol on either side, by its boxes', () => {
      expectPlaces(drawn('B313/!λμ!'), [[0, 8], [10, BOX], [10 + ROOM, BOX]]);
      expectPlaces(drawn('!λμ!/B313'), [[0, BOX], [ROOM, BOX], [ROOM + BOX + 2, 8]]);
    });

    it('moves a letter by the kerning written before it and draws it apart', () => {
      const builder = drawn('!λ!/RK:-1/!μ!');
      expectPlaces(builder, [[0, BOX], [ROOM - 1, BOX]]);
      // note: the two drawings are written as one path, as neighbouring letters are
      const starts = filledPathsOf(builder).flatMap(barStartsOf);
      expect(barDrawer.mock.calls.map(([text]) => text)).toEqual(expect.arrayContaining(['λ', 'μ']));
      expect(starts).toHaveLength(2);
      expect(starts[0]).toBeCloseTo(0.25 - CUT, 4);
      expect(starts[1]).toBeCloseTo(ROOM - 1 + 0.25 - CUT, 4);
    });

    it('places the letters of a run written from right to left from its right end', () => {
      const builder = drawn('!אבג!/B313');
      expect(lettersOf(builder).slice(0, 3)).toEqual(['א', 'ב', 'ג']);
      expectPlaces(builder, [[2 * ROOM, BOX], [ROOM, BOX], [0, BOX], [2 * ROOM + BOX + 2, 8]]);
      const paths = filledPathsOf(builder);
      expect(paths).toHaveLength(1);
      expect(barStartsOf(paths[0])[0]).toBeCloseTo(0.25 - CUT, 4);
    });

    it('measures a word that ends in such a run to the right end of the run', () => {
      const builder = drawn('B313/!אבג!');
      expectPlaces(builder, [[0, 8], [10 + 2 * ROOM, BOX], [10 + ROOM, BOX], [10, BOX]]);
      expect(builder.elements.children[0].width).toBeCloseTo(10 + 2 * ROOM + BOX, 4);
      expect(builder.elements.width).toBeCloseTo(10 + 2 * ROOM + BOX, 4);
    });

    // the word is 8 + 2 + the run (2 rooms and a box) wide either way; a word space is 8
    it.each(['!אבג!/B313//B313', 'B313/!אבג!//B313'])('stands the next word a word space after the whole of %s', (written) => {
      const [word, , next] = drawn(written).elements.children;
      expect(word.width).toBeCloseTo(10 + 2 * ROOM + BOX, 4);
      expect(next.x).toBeCloseTo(10 + 2 * ROOM + BOX + 8, 4);
    });

    it('reports, for the last letter of a run from right to left, the step to what follows the run', () => {
      const [, , last, symbol] = charactersOf(drawn('!אבג!/B313'));
      expect(last.x).toBeCloseTo(0, 4);
      expect(last.advanceX).toBeCloseTo(symbol.x, 4);
      expect(symbol.x).toBeCloseTo(2 * ROOM + BOX + 2, 4);
    });

    it('stands the next letter after the whole of a letter that an indicator reaches past', () => {
      const [first, second] = charactersOf(drawn('!λ!;B81/!μ!'));
      expect(first.width).toBeGreaterThan(BOX);
      expect(second.x - first.x).toBeCloseTo(first.width + ROOM - BOX, 4);
    });

    it('ends the run at a character with a second base part', () => {
      const builder = drawn('!λ!/!μ!;H/!ν!');
      expect(barDrawer.mock.calls.map(([text]) => text).sort()).toEqual(['λ', 'μ', 'ν']);
      // note: a letter and a character with a second base part stand a character gap apart
      expect(charactersOf(builder)[1].x).toBeCloseTo(BOX + 2, 4);
    });

    it('starts a run of its own at a mark written apart from its base', () => {
      const builder = drawn('!λ!/!\u0301!');
      expect(lettersOf(builder)).toEqual(['λ', '\u0301']);
      expect(barDrawer.mock.calls.map(([text]) => text).sort()).toEqual(['\u0301', 'λ']);
      expectPlaces(builder, [[0, BOX], [BOX + letterBoxCuts, BOX]]);
    });

    // K ends on the baseline at 16; g reaches under it, and a letter with no built-in
    // shape is given the same room under it, 17.18
    it('gives each letter its own bottom, under the baseline only for a letter that reaches there', () => {
      const [k, g, lambda] = charactersOf(drawn('!Kgλ!'));
      expect([k.bounds.maxY, g.bounds.maxY, lambda.bounds.maxY]).toEqual([16, 17.18, 17.18]);
    });
  });

  describe('when the device measures the run', () => {
    it('writes one text element for the run and one character for each letter', () => {
      const builder = measured('!Γεια!');
      expect(lettersOf(builder)).toEqual(['Γ', 'ε', 'ι', 'α']);
      expectPlaces(builder, [[0, BOX], [ROOM, BOX], [2 * ROOM, BOX], [3 * ROOM, BOX]]);
      expect(builder.svgCode.match(/<text /g)).toHaveLength(1);
      expect(builder.svgCode).toContain(textAt('Γεια', -CUT));
      expect(builder.warnings).toEqual([]);
    });

    it('writes a letter with something of its own as a text element of its own, at its place', () => {
      const builder = measured('!Γ!/[color=red]!ε!/!ια!');
      expect(builder.svgCode.match(/<text /g)).toHaveLength(3);
      expect(builder.svgCode).toContain(textAt('Γ', -CUT));
      expect(builder.svgCode).toContain(textAt('ε', ROOM - CUT, { fill: 'red' }));
      expect(builder.svgCode).toContain(textAt('ια', 2 * ROOM - CUT));
    });

    it('has the device draw a letter with a built-in shape that stands in the run', () => {
      const builder = measured('!K!/!λ!');
      expect(builder.svgCode).toContain(textAt('Kλ', -CUT));
      expect(filledPathsOf(builder)).toEqual([]);
    });

    // pins that the piece of a run drawn in one piece is the run's own layout, not a second one
    it('measures a run drawn in one piece no more often than one drawn in several', () => {
      const timesMeasured = (written) => {
        measured(written);
        return device.measurer.mock.calls.filter(([run]) => run === 'Γεια').length;
      };
      const inOnePiece = timesMeasured('!Γεια!');
      expect(inOnePiece).toBeGreaterThan(0);
      expect(inOnePiece).toBe(timesMeasured('!Γ!/[color=red]!ε!/!ια!'));
    });

    it.each(['!Γ!/[x=1]!ε!', '!Γ!/!ε!:1'])('writes the letter moved by an x of its own apart, where it stands: %s', (written) => {
      const builder = measured(written);
      expect(textsOf(builder)).toEqual(['Γ', 'ε']);
      expect(builder.svgCode).toContain(textAt('ε', ROOM + 1 - CUT));
    });

    it.each(['!Γ!/[y=1]!ε!', '!Γ!/!ε!:0,1'])('writes the letter at a height of its own apart, at that height: %s', (written) => {
      const builder = measured(written);
      expect(textsOf(builder)).toEqual(['Γ', 'ε']);
      expect(builder.svgCode).toContain(textAt('ε', ROOM - CUT, { y: 17 }));
    });

    it.each([
      ['a link', '[href=https://example.com]', '<a href="https://example.com"'],
      ['an id', '[id=one]', '<g id="one"'],
      ['an opacity', '[opacity=0.5]', '<g opacity="0.5"'],
      ['a class', '[class=mark]', '<g class="mark"'],
      ['a data attribute', '[data-x=1]', '<g data-x="1"'],
      ['an attribute on its part', '[opacity=0.5]>', '<g opacity="0.5"'],
    ])('writes a letter that holds %s apart, inside what that writes around it', (_, bracket, opening) => {
      const builder = measured(`!Γ!/${bracket}!ε!/!ια!`);
      expect(textsOf(builder)).toEqual(['Γ', 'ε', 'ια']);
      expect(textsInside(builder, opening)).toEqual(['ε']);
    });

    it('keeps the letters after a letter with an attribute of its own out of what that writes around it', () => {
      const builder = measured('[id=one]!Γ!/!εια!');
      expect(textsOf(builder)).toEqual(['Γ', 'εια']);
      expect(textsInside(builder, '<g id="one"')).toEqual(['Γ']);
    });

    it('writes a letter moved left by an x of its own apart from the letters after it, which stay', () => {
      const builder = measured('!Γ!/[x=-2]!ε!/!ια!');
      expect(textsOf(builder)).toEqual(['Γ', 'ε', 'ια']);
      expect(builder.svgCode).toContain(textAt('ε', ROOM - 2 - CUT));
      expect(builder.svgCode).toContain(textAt('ια', 2 * ROOM - CUT));
    });

    // pins the boundary: only an x under zero leaves the letters after it behind
    it('keeps a letter with an x of zero in one element with the letter after it', () => {
      expect(textsOf(measured('[x=0]!Γ!/!ε!'))).toEqual(['Γε']);
    });

    it('keeps a text that is moved as a block in one element', () => {
      const builder = measured('!Γε!:2,3');
      expect(textsOf(builder)).toEqual(['Γε']);
      expect(builder.svgCode).toContain(textAt('Γε', 2 - CUT, { y: 19 }));
    });

    it('writes a letter that carries an indicator apart from the letter after it', () => {
      expect(textsOf(measured('!Γ!;B81/!ε!'))).toEqual(['Γ', 'ε']);
      expect(textsOf(measured('!Γ!/!ε!;B81'))).toEqual(['Γ', 'ε']);
    });

    it('writes a letter whose part holds an option apart, with that option', () => {
      const builder = measured('!Γ!/[color=red]>!ε!');
      expect(textsOf(builder)).toEqual(['Γ', 'ε']);
      expect(builder.svgCode).toContain(textAt('ε', ROOM - CUT, { fill: 'red' }));
    });

    it('reads two letters with an emptied character between them as one run', () => {
      const builder = measured('!Γ!/[color=red]/!ε!');
      expect(textsOf(builder)).toEqual(['Γε']);
      expectPlaces(builder, [[0, BOX], [BOX + 2, 0], [ROOM, BOX]]);
    });
  });

  describe('when a letter a font draws stands in no run', () => {
    it('starts the letter\'s box, not its ink, where a later part is placed', () => {
      expect(barStartsOf(filledPathsOf(drawn('H;!λ!:3,0'))[0])[0]).toBeCloseTo(3 + 0.25 - CUT, 4);
    });

    it('writes the device\'s letter from one cut before where a later part is placed', () => {
      expect(measured('H;!λ!:3,0').svgCode).toContain(textAt('λ', 3 - CUT));
    });

    it.each([['a text drawer', drawn], ['the device', measured]])('gives the part the room of the letter\'s box where %s draws it', (_, built) => {
      expect(charactersOf(built('H;!λ!:10,0'))[0].width).toBeCloseTo(10 + BOX, 4);
    });

    it('draws the letter of a character with a second base part where it is drawn alone', () => {
      const alone = barStartsOf(filledPathsOf(drawn('!λ!'))[0])[0];
      expect(alone).toBeCloseTo(0.25 - CUT, 4);
      expect(barStartsOf(filledPathsOf(drawn('!λ!;H'))[0])[0]).toBeCloseTo(alone, 4);
    });

    // a letter with no built-in shape is given the room of a letter that descends, to 17.18
    it('gives the letter the room under the baseline that it has as a character', () => {
      const asCharacter = charactersOf(drawn('!λ!'))[0].bounds.maxY;
      expect(asCharacter).toBe(17.18);
      expect(charactersOf(drawn('H;!λ!'))[0].bounds.maxY).toBe(asCharacter);
    });

    it('ends a run at a refused text between two letters', () => {
      const builder = drawn('!λ!/!μν!;B81/!ξ!');
      expect(codesOf(builder)).toEqual([WARNING_CODES.WORD_AS_PART]);
      expect(barDrawer.mock.calls.map(([text]) => text).sort()).toEqual(['λ', 'ξ']);
    });
  });

  describe('when the device measures one letter but not the run', () => {
    const oneLetterDevice = () => Object.assign(
      vi.fn((run) => ([...run].length === 1 ? barDevice()(run) : null)),
      { advanceOf: vi.fn((part) => [...part].length * ROOM) },
    );

    it('draws the run letter by letter and asks the device for none of its letters', () => {
      device.measurer = oneLetterDevice();
      const builder = new BlissSVGBuilder('!Γε!');
      expect(builder.svgCode).not.toContain('<text ');
      expectPlaces(builder, [[0, 2], [2 + letterBoxCuts, 2]]);
      expect(builder.warnings.map((warning) => [warning.code, warning.source]))
        .toEqual([[WARNING_CODES.MISSING_LETTER_SHAPES, '!Γε!']]);
      expect(device.measurer.mock.calls.map(([run]) => run)).not.toContain('Γ');
    });

    it('has the device draw such a letter where it is a run of its own', () => {
      device.measurer = oneLetterDevice();
      expect(textsOf(new BlissSVGBuilder('!Γ!'))).toEqual(['Γ']);
    });
  });
});
