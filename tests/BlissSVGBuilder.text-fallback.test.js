import { describe, it, expect } from 'vitest';
import { createTextShape } from '../src/lib/bliss-shape-creators.js';
import { builtInLetterShapeOf } from '../src/lib/bliss-text-run.js';
import { BlissSVGBuilder } from '../src/index.js';
import { filledPathPoints } from './utils/flatten-path.js';
import { blissElementDefinitions } from '../src/lib/bliss-element-definitions.js';

/**
 * Pins the text-fallback rendering path: characters with hardcoded SVG path
 * data render via <path>; a run holding a character without is its letters
 * all the same, one character each, drawn as a text of them is (where nothing
 * draws a letter, a box for it and a warning, see
 * `BlissSVGBuilder.x-letters-without-shapes.test.js`).
 * The boundary is whether a letter has a built-in shape
 * (`builtInLetterShapeOf`), the shape of a text is made by
 * `createTextShape`, and the user-visible surface is the X-prefix DSL
 * (Xhello, Xα, Xc/Xa/Xf/Xé, Xhello//Xpiǎ).
 *
 * Covers:
 * - Which letters have a built-in shape, across the hardcoded character set
 *   (ASCII a-z / A-Z, Swedish å/ä/ö/Å/Ä/Ö, Latin Extended é/ñ/ü/ç, Cyrillic)
 *   and outside it (Greek, CJK).
 * - The shape `createTextShape` makes: getPath emits the letters as filled
 *   shapes in the color; the shape carries no letter, glyph code or code
 *   name, which belong to the character that holds it.
 * - Builder rendering of X-prefixed multi-character strings (Xhello → 5
 *   paths, Xα → 1 box, Xcafé → 4 paths) and explicit X-code sequences
 *   joined by `/` (Xh/Xα/Xl/Xl/Xo is the five characters of Xhαllo, a box for
 *   the one that lacks hardcoded data; Xh/Xe/Xl/Xl/Xo → 5 paths).
 * - Hardcoded diacritic letters (é/ñ/ü/ç/å/Å) render as <path>, never
 *   <text>; kerning is intact (monotonically increasing x-coordinates
 *   across the glyphs of Xcafé).
 * - Letters of the wider Latin blocks with no hardcoded data (Xǎ, Xǔ, Xḿ;
 *   Xpiǎ; cross-word Xhello//Xpiǎ) render as one character a letter, with a
 *   box for that letter, beside the paths of the outlined ones.
 * - A word holding a character outside the set (Xhello//Xpi漢) is surfaced
 *   as an UNKNOWN_CODE warning rather than silently dropped, naming the
 *   whole written token and taking no outlined word down with it.
 * - Round-trip of partial-fallback inputs through `toJSON` preserves
 *   the rendered SVG byte-identically.
 * - Option-bracket routing (run-to-stable Phase 2.2): a character-level
 *   `[opts]` or part-level `[opts]>` prefix no longer hides an X-run from
 *   fallback routing. [color=green]Xλ renders the green fallback letter
 *   with no warning but its missing shape; a prefixed multi-letter run
 *   behaves exactly like its written `/`-expansion (option rides the first
 *   expanded glyph; on an all-fallback run, which was one glyph, it rides
 *   every letter); an option-prefixed member of an X-sequence keeps its
 *   styling to itself, in a run reported once. A `;`-part slot routes the
 *   one-glyph answer
 *   (`B291;Xλ`) and still refuses a word (`B291;Xab`).
 * - The old internal key `XTXT_` (`XTXT_hello`, `XTXT_a`, `XTXT_hαllo`)
 *   read as the unknown code it is, never as the letters after it: alone,
 *   in a part slot, before a `;` part and in a definition.
 * - Registry isolation: rendering a letter drawn as text registers nothing
 *   under `XTXT_`, and two builders with different such inputs render
 *   independently.
 *
 * Does NOT cover:
 * - The round trip of a letter drawn as text through `toJSON` (the
 *   rendered-SVG-identity contract), see
 *   `BlissSVGBuilder.round-trip.test.js`.
 * - The old internal key everywhere else it can be handed in, see
 *   `BlissSVGBuilder.x-codes-removed.test.js`.
 * - External glyph rendering for non-text X-codes (the canonical Xa
 *   single-char form is touched here as a regression check; the broader
 *   external-glyph contract lives in `BlissSVGBuilder.external-glyphs.test.js`).
 * - Which characters an X run accepts (the Latin blocks and their edges, a
 *   hyphen between two letters), see `BlissSVGBuilder.x-run-characters.test.js`;
 *   other scripts (CJK and the rest) are tracked at issue #26.
 * - Expanding the hardcoded path-data set to cover more diacritic
 *   variants (a separate, future task; not currently prioritized).
 */
describe('BlissSVGBuilder text fallback', () => {
  const renderSvg = (input) => new BlissSVGBuilder(input).svgCode;
  const externalGlyphPaths = (svg) => svg.match(/<path[^>]*stroke="none"[^>]*>/g) ?? [];
  const externalGlyphPathDs = (svg) => [...svg.matchAll(/<path[^>]*stroke="none"[^>]*d="([^"]+)"/g)];
  const hasBuiltInShape = (letter) => builtInLetterShapeOf(letter) !== null;
  const firstMx = (d) => {
    const m = d.match(/M(-?\d+\.?\d*),/);
    return m ? parseFloat(m[1]) : null;
  };
  // A built-in letter is one outline or several, each starting at an `M` of
  // its own. The letters of a word are drawn as one path, so the first outline
  // of each letter of `text` is found by counting the outlines before it.
  const outlineCountOf = (letter) => builtInLetterShapeOf(letter).getPath().split('M').length - 1;
  const letterStartsIn = (d, text) => {
    const outlines = d.split(/(?=M)/);
    const before = (index) => [...text].slice(0, index).reduce((count, letter) => count + outlineCountOf(letter), 0);
    return [...text].map((_, index) => outlines[before(index)]);
  };

  describe('when asking whether an individual letter has a built-in shape', () => {
    it('reports true for hardcoded ASCII lowercase characters', () => {
      expect(hasBuiltInShape('a')).toBe(true);
      expect(hasBuiltInShape('z')).toBe(true);
      expect(hasBuiltInShape('m')).toBe(true);
    });

    it('reports true for hardcoded ASCII uppercase characters', () => {
      expect(hasBuiltInShape('A')).toBe(true);
      expect(hasBuiltInShape('Z')).toBe(true);
    });

    it('reports true for hardcoded Swedish characters (å/ä/ö/Å/Ä/Ö)', () => {
      expect(hasBuiltInShape('å')).toBe(true);
      expect(hasBuiltInShape('ä')).toBe(true);
      expect(hasBuiltInShape('ö')).toBe(true);
      expect(hasBuiltInShape('Å')).toBe(true);
      expect(hasBuiltInShape('Ä')).toBe(true);
      expect(hasBuiltInShape('Ö')).toBe(true);
    });

    it('reports false for characters not in the hardcoded set', () => {
      expect(hasBuiltInShape('α')).toBe(false); // Greek alpha
      expect(hasBuiltInShape('β')).toBe(false); // Greek beta
      expect(hasBuiltInShape('漢')).toBe(false); // Chinese
      expect(hasBuiltInShape('あ')).toBe(false); // Japanese hiragana
    });

    it('reports true for hardcoded Latin Extended characters', () => {
      expect(hasBuiltInShape('é')).toBe(true);
      expect(hasBuiltInShape('ñ')).toBe(true);
      expect(hasBuiltInShape('ü')).toBe(true);
      expect(hasBuiltInShape('ç')).toBe(true);
    });

    it('reports true for hardcoded Cyrillic characters', () => {
      expect(hasBuiltInShape('я')).toBe(true);
      expect(hasBuiltInShape('б')).toBe(true);
      expect(hasBuiltInShape('Ж')).toBe(true);
    });
  });

  describe('when creating a text shape directly', () => {
    it('returns a shape with what a part is drawn by for a single character, and nothing that names the letter', () => {
      const glyph = createTextShape('é');
      expect(glyph).toHaveProperty('getPath');
      expect(glyph).toHaveProperty('width');
      expect(glyph).toHaveProperty('height');
      // the character that holds the shape says what letter it is
      expect(glyph.isExternalGlyph).toBeUndefined();
      expect(glyph.char).toBeUndefined();
      expect(glyph.glyphCode).toBeUndefined();
    });

    it('emits the letter from getPath as a filled shape, not a text element', () => {
      const glyph = createTextShape('é');
      const pathOutput = glyph.getPath(0, 0, {});
      // closes the path of lines it is written into, and opens the next
      expect(pathOutput).toMatch(/^"\/><path stroke="none" fill="#000000" d="M[^"]+"\/><path d="$/);
      expect(pathOutput).not.toContain('<text');
    });

    it('applies the color option to the rendered text element', () => {
      const glyph = createTextShape('ñ');
      const pathOutput = glyph.getPath(0, 0, { color: 'red' });
      expect(pathOutput).toContain('fill="red"');
    });

    it('exposes no code name, letter or glyph code for multi-character strings', () => {
      const glyph = createTextShape('héllo');
      const pathOutput = glyph.getPath(0, 0, {});
      expect(pathOutput).toMatch(/^"\/><path stroke="none" fill="#000000" d="M[^"]+"\/><path d="$/);
      // A text of several letters is a shape and nothing more: no `char`,
      // no `glyphCode`, and no code name of the library's own.
      expect(glyph.char).toBeUndefined();
      expect(glyph.glyphCode).toBeUndefined();
      expect(glyph.codeName).toBeUndefined();
    });
  });

  describe('when rendering X-prefixed multi-character strings via the builder', () => {
    it('renders Xhello as one path element holding five letters (all chars have hardcoded data)', () => {
      const svg = renderSvg('Xhello');
      expect(svg).not.toContain('<text');
      expect(externalGlyphPaths(svg)).toHaveLength(1);
      expect(letterStartsIn(externalGlyphPathDs(svg)[0][1], 'hello').filter(Boolean)).toHaveLength(5);
    });

    it('renders Xhéllo as one path element holding five letters (é has hardcoded data)', () => {
      const svg = renderSvg('Xhéllo');
      expect(svg).not.toContain('<text');
      expect(externalGlyphPaths(svg)).toHaveLength(1);
      expect(letterStartsIn(externalGlyphPathDs(svg)[0][1], 'héllo').filter(Boolean)).toHaveLength(5);
    });

    it('renders Xα as a box since Greek alpha lacks hardcoded data', () => {
      const svg = renderSvg('Xα');
      expect(svg).not.toContain('<text');
      expect(svg).toContain('<path d="M0,12h2v4h-2z"/>');
    });

    it('renders Xcafé as path elements (é has hardcoded data)', () => {
      const svg = renderSvg('Xcafé');
      expect(svg).not.toContain('<text');
      expect(svg).toContain('<path');
    });

    it('keeps the existing Xa single-character syntax rendering as path', () => {
      const svg = renderSvg('Xa');
      expect(svg).not.toContain('<text');
      expect(svg).toContain('<path');
    });

    it('renders Xhello with monotonically increasing x-coordinates per glyph', () => {
      const svg = renderSvg('Xhello');
      const paths = externalGlyphPathDs(svg);
      expect(paths).toHaveLength(1);
      const xCoords = letterStartsIn(paths[0][1], 'hello').map(firstMx);
      expect(xCoords).toHaveLength(5);
      for (let i = 1; i < xCoords.length; i++) {
        expect(xCoords[i]).toBeGreaterThan(xCoords[i - 1]);
      }
    });
  });

  describe('when rendering explicit X-code sequences joined by /', () => {
    it('renders Xh/Xα/Xl/Xl/Xo as the five characters of Xhαllo, a box for the one that lacks hardcoded data', () => {
      const builder = new BlissSVGBuilder('Xh/Xα/Xl/Xl/Xo');
      const svg = builder.svgCode;
      expect(builder.toJSON().groups[0].glyphs).toHaveLength(5);
      expect(svg).toBe(renderSvg('Xhαllo'));
      expect(svg).not.toContain('<text');
      // h in a filled path, the box of α, then l, l and o in a filled path:
      // the box is a stroked path between them, which ends a filled one
      expect(externalGlyphPaths(svg)).toHaveLength(2);
      expect(svg.match(/h2v4h-2z/g)).toHaveLength(1);
    });

    it('renders Xh/Xe/Xl/Xl/Xo as one path element holding five letters when all chars have hardcoded data', () => {
      const svg = renderSvg('Xh/Xe/Xl/Xl/Xo');
      expect(svg).not.toContain('<text');
      expect(externalGlyphPaths(svg)).toHaveLength(1);
      expect(letterStartsIn(externalGlyphPathDs(svg)[0][1], 'hello').filter(Boolean)).toHaveLength(5);
    });

    it('renders Xc/Xa/Xf/Xé as one path element holding four letters (é has hardcoded data)', () => {
      const svg = renderSvg('Xc/Xa/Xf/Xé');
      expect(svg).not.toContain('<text');
      expect(externalGlyphPaths(svg)).toHaveLength(1);
      expect(letterStartsIn(externalGlyphPathDs(svg)[0][1], 'café').filter(Boolean)).toHaveLength(4);
    });
  });

  describe('when rendering hardcoded diacritic letters', () => {
    it.each([
      ['Xé'],
      ['Xñ'],
      ['Xü'],
      ['Xç'],
      ['Xå'],
      ['XÅ'],
    ])('renders %s as a path element with no <text> fallback', (input) => {
      const svg = renderSvg(input);
      expect(svg).not.toContain('<text');
      expect(svg).toContain('<path');
    });

    it('renders Xcafé with monotonically increasing x-coordinates per glyph (kerning intact for diacritic-bearing words)', () => {
      const svg = renderSvg('Xcafé');
      const paths = externalGlyphPathDs(svg);
      expect(paths).toHaveLength(1);
      const xCoords = letterStartsIn(paths[0][1], 'café').map(firstMx);
      expect(xCoords).toHaveLength(4);
      for (let i = 1; i < xCoords.length; i++) {
        expect(xCoords[i]).toBeGreaterThan(xCoords[i - 1]);
      }
    });
  });

  // The X-prefix DSL accepts the letters of Basic Latin, Latin-1, Latin
  // Extended-A and -B, IPA Extensions, Latin Extended Additional, Greek and
  // Cyrillic; a letter there with no hardcoded outline falls back to the
  // <text> path. Which characters exactly, block edges included, is pinned in
  // `BlissSVGBuilder.x-run-characters.test.js`; other scripts (CJK and the
  // rest) are tracked at https://github.com/hlridge/bliss-svg-builder/issues/26.
  describe('when a base+diacritic letter of the wider Latin blocks lacks hardcoded data', () => {
    // regression: see issue #39. A run holding ǎ used to be truncated at the
    // character class and its tail spliced onto the last expanded code, so the
    // ordinary outlined letter `i` was consumed by the failing token and Xpiǎ
    // rendered `p` alone. The whole written token is one text glyph now.
    it('round-trips Xpiǎ through toJSON with byte-identical SVG output', () => {
      const original = new BlissSVGBuilder('Xpiǎ');
      const roundTripped = new BlissSVGBuilder(original.toJSON());
      expect(roundTripped.svgCode).toBe(original.svgCode);
    });

    it.each([
      ['Xǎ', 'a with caron, Pinyin'],
      ['Xǔ', 'u with caron, Pinyin'],
      ['Xḿ', 'm with acute'],
    ])('renders %s as a box since the letter lacks hardcoded data (%s)', (input) => {
      const builder = new BlissSVGBuilder(input);
      expect(builder.warnings.map((w) => [w.code, w.source])).toEqual([['MISSING_LETTER_SHAPES', `!${input.slice(1)}!`]]);
      expect(builder.svgCode).not.toContain('<text');
      expect(builder.svgCode.match(/h2v4h-2z/g)).toHaveLength(1);
      expect(externalGlyphPaths(builder.svgCode)).toHaveLength(0);
    });

    it('renders Xpiǎ as its three characters when one char of the word lacks hardcoded data', () => {
      const builder = new BlissSVGBuilder('Xpiǎ');
      expect(builder.warnings.map((w) => [w.code, w.source])).toEqual([['MISSING_LETTER_SHAPES', '!piǎ!']]);
      expect(builder.toJSON().groups[0].glyphs).toEqual([{ parts: [{ text: 'p' }] }, { parts: [{ text: 'i' }] }, { parts: [{ text: 'ǎ' }] }]);
      // p and i in one filled path, then the box of ǎ
      expect(externalGlyphPaths(builder.svgCode)).toHaveLength(1);
      expect(letterStartsIn(externalGlyphPathDs(builder.svgCode)[0][1], 'pi').filter(Boolean)).toHaveLength(2);
      expect(builder.svgCode.match(/h2v4h-2z/g)).toHaveLength(1);
      expect(builder.toString()).toBe('!piǎ!');
    });

    it('renders Xhello//Xpiǎ as paths for the hardcoded word and three characters for the fallback word', () => {
      const builder = new BlissSVGBuilder('Xhello//Xpiǎ');
      expect(builder.warnings.map((w) => [w.code, w.source])).toEqual([['MISSING_LETTER_SHAPES', '!piǎ!']]);
      // one path: the five letters of the outlined word, then p and i of the other
      expect(externalGlyphPaths(builder.svgCode)).toHaveLength(1);
      expect(letterStartsIn(externalGlyphPathDs(builder.svgCode)[0][1], 'hellopi').filter(Boolean)).toHaveLength(7);
      // note: the word space between the two words is a group of its own
      expect(builder.toJSON().groups[2].glyphs).toEqual([{ parts: [{ text: 'p' }] }, { parts: [{ text: 'i' }] }, { parts: [{ text: 'ǎ' }] }]);
      expect(builder.svgCode.match(/h2v4h-2z/g)).toHaveLength(1);
      expect(builder.toString()).toBe('!hello!//!piǎ!');
      expect(new BlissSVGBuilder(builder.toString()).svgCode).toBe(builder.svgCode);
    });
  });

  // A token carrying a character outside the accepted set is rejected WHOLE
  // and surfaced as an UNKNOWN_CODE warning: not silently dropped, and never
  // split at the character class.
  describe('when a word holds a character outside the X-prefix character set', () => {
    it('emits an UNKNOWN_CODE warning naming the whole failing word in Xhello//Xpi漢 (cross-word)', () => {
      const builder = new BlissSVGBuilder('Xhello//Xpi漢');
      expect(builder.warnings).toContainEqual(expect.objectContaining({
        code: 'UNKNOWN_CODE',
        source: 'Xpi漢',
      }));
    });

    it('keeps the outlined word of Xhello//Xpi漢 intact when the other word fails', () => {
      // the token does not lex, so the whole word drops and only its word break
      // survives, the same shape a trailing `B291//` already serializes to
      const builder = new BlissSVGBuilder('Xhello//Xpi漢');
      expect(builder.toJSON().groups[0].glyphs).toHaveLength(5);
      expect(builder.toString()).toBe('!hello!//');
      expect(new BlissSVGBuilder(builder.toString()).svgCode).toBe(builder.svgCode);
    });
  });

  // Phase 2.2 acceptance criterion (1.4 review MAJOR-1): an option bracket
  // must not hide an X-run from XTXT_ routing. processXCodes now looks
  // through a leading `[opts]` / `[opts]>` prefix at a glyph boundary.
  describe('when an option bracket precedes a fallback letter', () => {
    it('renders [color=green]Xλ as a green box, reporting only its missing shape', () => {
      const bracketed = new BlissSVGBuilder('[color=green]Xλ');
      expect(bracketed.svgCode).toContain('h2v4h-2z');
      expect(bracketed.svgCode).toContain('green');
      expect(bracketed.warnings.map((w) => [w.code, w.source])).toEqual([['MISSING_LETTER_SHAPES', '!λ!']]);
      // regression: the bracket used to defeat XTXT_ routing entirely —
      // UNKNOWN_CODE and no render while bare Xλ rendered
      expect(renderSvg('Xλ')).toContain('h2v4h-2z');
    });

    it('round-trips the bracketed fallback letter byte-stably', () => {
      const b = new BlissSVGBuilder('[color=green]Xλ');
      expect(b.toString()).toBe('[color=green]!λ!');
      expect(new BlissSVGBuilder(b.toString()).svgCode).toBe(b.svgCode);
    });

    it('renders a part-option-prefixed fallback letter, reporting only its missing shape', () => {
      const b = new BlissSVGBuilder('[color=red]>Xλ');
      expect(b.svgCode).toContain('h2v4h-2z');
      expect(b.warnings.map((w) => [w.code, w.source])).toEqual([['MISSING_LETTER_SHAPES', '!λ!']]);
    });

    // pins the outlined-letter pass-through: only a FALLBACK letter is
    // rewritten to XTXT_; a hardcoded letter behind a bracket keeps its
    // path-outline route
    it('keeps an outlined letter behind a bracket on the path route', () => {
      const b = new BlissSVGBuilder('[color=green]XA');
      expect(b.warnings).toEqual([]);
      expect(b.svgCode).toContain('<path');
      expect(b.svgCode).not.toContain('<text');
    });
  });

  describe('when an option bracket precedes a multi-letter X-run', () => {
    it('behaves exactly like the written /-expansion for outlined letters', () => {
      // an X-run is its letters (a bracket before Xab rides the first), so the
      // prefixed form must equal its expansion: option on the first glyph
      const sugar = new BlissSVGBuilder('[color=green]Xab');
      const written = new BlissSVGBuilder('[color=green]Xa/Xb');
      expect(sugar.warnings).toEqual([]);
      expect(sugar.svgCode).toBe(written.svgCode);
      expect(sugar.toString()).toBe('[color=green]!a!/!b!');
    });

    it('styles every letter of an all-fallback run, which was one styled glyph', () => {
      const b = new BlissSVGBuilder('[color=green]Xλμ');
      expect(b.warnings.map((w) => [w.code, w.source])).toEqual([['MISSING_LETTER_SHAPES', '!λμ!']]);
      expect(b.toJSON().groups[0].glyphs).toHaveLength(2);
      expect(b.toString()).toBe('[color=green]!λμ!');
      expect(b.svgCode.match(/h2v4h-2z/g)).toHaveLength(2);
      expect(b.svgCode.match(/<g stroke="green">/g)).toHaveLength(2);
      expect(new BlissSVGBuilder(b.toString()).svgCode).toBe(b.svgCode);
    });

    it('routes a part-option prefix on a multi-letter run like its written expansion', () => {
      const sugar = new BlissSVGBuilder('[color=red]>Xab');
      const written = new BlissSVGBuilder('[color=red]>Xa/Xb');
      expect(sugar.warnings).toEqual([]);
      expect(sugar.svgCode).toBe(written.svgCode);
    });
  });

  describe('when an option-prefixed member sits inside an X-sequence', () => {
    it('keeps its styling to itself, in a run that is reported once as the text it is', () => {
      const b = new BlissSVGBuilder('Xa/[color=green]Xλ/Xb');
      expect(b.warnings.map((w) => [w.code, w.source])).toEqual([['MISSING_LETTER_SHAPES', '!aλb!']]);
      expect(b.toString()).toBe('!a!/[color=green]!λ!/!b!');
      // a and b stay outlined paths; only the styled λ falls back, to its box
      expect(b.toJSON().groups[0].glyphs).toHaveLength(3);
      expect(b.svgCode.match(/h2v4h-2z/g)).toHaveLength(1);
      expect(externalGlyphPaths(b.svgCode).length).toBeGreaterThanOrEqual(2);
      expect(new BlissSVGBuilder(b.toString()).svgCode).toBe(b.svgCode);
    });
  });

  describe('when an X-code sits in a ;-part slot', () => {
    // This describe used to pin the opposite: `B291;Xλ` warned UNKNOWN_CODE
    // because the part slot never read X codes at all. A letter written in a
    // slot is read as the one-letter text it spells; a word still fails,
    // which is the boundary this describe really guards.
    it('draws a letter with no built-in shape as its text', () => {
      const b = new BlissSVGBuilder('B291;Xλ');
      expect(b.warnings.map((w) => [w.code, w.source])).toEqual([['MISSING_LETTER_SHAPES', '!λ!']]);
      expect(b.svgCode).toContain('h2v4h-2z');
      expect(b.svgCode).toBe(new BlissSVGBuilder('B291;!λ!').svgCode);
      expect(b.svgCode).not.toBe(new BlissSVGBuilder('B291;XTXT_λ').svgCode);
    });

    it('refuses a word, so a run never splits one glyph across many', () => {
      const b = new BlissSVGBuilder('B291;Xab');
      expect(b.warnings.map((w) => w.code)).toContain('WORD_AS_PART');
      expect(b.svgCode).not.toContain('<text');
    });
  });

  // A `toJSON()` re-ingest used to convert ANY unregistered `X…` code to the
  // internal text-fallback form, with no check that it was a legal X token. So
  // a code the DSL rejects came back as accepted content and the warning
  // vanished: `Xhello.world` warns and renders nothing when parsed, but through
  // JSON it rendered the text with no warning at all. The object path now asks
  // the same grammar the DSL asks.
  describe('when a rejected X code arrives through object input', () => {
    const authored = (code) => new BlissSVGBuilder({
      groups: [{ glyphs: [{ codeName: code, parts: [{ codeName: code }] }] }],
    });

    it('reports the same warning the direct parse reports', () => {
      // `Xa.Xb` is the one that pins the pattern's LEADING anchor: without it,
      // the trailing `Xb` alone would match and the whole token would route to
      // text on the object path while the DSL rejects it. (`Xa-Xb` did this
      // until a hyphen between two letters joined the run grammar.)
      for (const code of ['Xhello.world', 'X9', 'Xab9', 'X-', 'XRAY1', 'Xa.Xb']) {
        const direct = new BlissSVGBuilder(code);
        expect(direct.warnings.map(w => w.code)).toEqual(['UNKNOWN_CODE']);
        expect(authored(code).warnings.map(w => w.code)).toEqual(['UNKNOWN_CODE']);
      }
    });

    it('renders byte-identically to the direct parse after a toJSON round-trip', () => {
      for (const code of ['Xhello.world', 'X9', 'X-']) {
        const direct = new BlissSVGBuilder(code);
        expect(new BlissSVGBuilder(direct.toJSON()).svgCode).toBe(direct.svgCode);
      }
    });

    it('still ingests a letter drawn as text arriving from a real toJSON, and the old internal key as the unknown code it is', () => {
      for (const input of ['Xλ', 'Xhαllo', 'XTXT_hi']) {
        const direct = new BlissSVGBuilder(input);
        // a letter with no shape is reported, and the same from the save
        expect(direct.warnings.map((w) => w.code)).toEqual(input === 'XTXT_hi' ? ['UNKNOWN_CODE'] : ['MISSING_LETTER_SHAPES']);
        const rebuilt = new BlissSVGBuilder(direct.toJSON());
        expect(rebuilt.warnings).toEqual(direct.warnings);
        expect(rebuilt.svgCode).toBe(direct.svgCode);
      }
    });

    it('reads an all-outlined run as its letters, as the written string is read', () => {
      // `XOH` authored as object data was one text character, where the
      // written string was two letters. An X code in an object is read as the
      // text it names now, so the two agree.
      expect(authored('XOH').warnings).toEqual([]);
      expect(authored('XOH').toJSON().groups[0].glyphs).toHaveLength(2);
      expect(new BlissSVGBuilder('XOH').toJSON().groups[0].glyphs).toHaveLength(2);
      expect(authored('XOH').svgCode).toBe(new BlissSVGBuilder('XOH').svgCode);
    });
  });

  describe('when the old internal key is written before letters', () => {
    // `XTXT_` was the library's own key for a run drawn as text, and a typed
    // one was read as the letters after it by accident. It is a code name
    // like any other now: where nothing is defined under it, an unknown code,
    // saved as written, so it reads back as the same unknown code.
    it('reads XTXT_hello as one unknown code, not as five outlined letters', () => {
      const builder = new BlissSVGBuilder('XTXT_hello');
      expect(builder.toJSON().groups[0].glyphs).toHaveLength(1);
      expect(builder.svgCode).not.toContain('<text');
      expect(builder.warnings.map((w) => [w.code, w.source])).toEqual([['UNKNOWN_CODE', 'XTXT_hello']]);
    });

    it('does not draw the picture of the letters written plainly', () => {
      expect(new BlissSVGBuilder('XTXT_hello').svgCode)
        .not.toBe(new BlissSVGBuilder('Xhello').svgCode);
      expect(new BlissSVGBuilder('B291/XTXT_hello').svgCode)
        .not.toBe(new BlissSVGBuilder('B291/Xhello').svgCode);
    });

    it('survives a round trip, saved as written', () => {
      for (const input of ['XTXT_hello', 'XTXT_a', 'B291/XTXT_hello', 'Xb/XTXT_a']) {
        const builder = new BlissSVGBuilder(input);
        expect(new BlissSVGBuilder(builder.toString()).svgCode).toBe(builder.svgCode);
      }
    });

    it('reads the key the same way inside a definition code string', () => {
      BlissSVGBuilder.define({ TXTALLOUTLINED: { codeString: 'XTXT_hello' } });
      try {
        const builder = new BlissSVGBuilder('TXTALLOUTLINED');
        expect(builder.toJSON().groups[0].glyphs).toHaveLength(1);
        expect(builder.warnings.map((w) => [w.code, w.source])).toEqual([['UNKNOWN_CODE', 'XTXT_hello']]);
        expect(builder.svgCode).not.toBe(new BlissSVGBuilder('Xhello').svgCode);
      } finally {
        BlissSVGBuilder.removeDefinition('TXTALLOUTLINED');
      }
    });

    it('reports a part composed onto it as onto any unknown code, where the written letters are refused as a word', () => {
      const key = new BlissSVGBuilder('XTXT_hello;C8');
      const written = new BlissSVGBuilder('Xhello;C8');
      expect(key.warnings.map((w) => [w.code, w.source])).toEqual([['UNKNOWN_CODE', 'XTXT_hello']]);
      expect(written.warnings.map(w => w.code)).toContain('WORD_AS_PART');
    });

    it.each([
      ['XTXT_a;B86', 'Xa;B86'],
      ['XTXT_ab;B86', 'Xab;B86'],
    ])('saves %s as written and not as %s saves, the key naming no letters', (key, written) => {
      expect(new BlissSVGBuilder(key).toString()).toBe(key);
      expect(new BlissSVGBuilder(key).toJSON()).not.toEqual(new BlissSVGBuilder(written).toJSON());
    });

    it('is an unknown code in a part slot, where the written letters are refused as a word', () => {
      const key = new BlissSVGBuilder('B291;XTXT_hello');
      const written = new BlissSVGBuilder('B291;Xhello');
      expect(key.warnings.map((w) => [w.code, w.source])).toEqual([['UNKNOWN_CODE', 'XTXT_hello']]);
      expect(written.warnings.map(w => w.code)).toContain('WORD_AS_PART');
      expect(new BlissSVGBuilder(key.toString()).svgCode).toBe(key.svgCode);
    });

    it('is no letter as a part when one letter follows it', () => {
      const key = new BlissSVGBuilder('B291;XTXT_a');
      expect(key.warnings.map((w) => [w.code, w.source])).toEqual([['UNKNOWN_CODE', 'XTXT_a']]);
      expect(key.svgCode).not.toBe(new BlissSVGBuilder('B291;Xa').svgCode);
    });

    it('reads the key before a digit or nothing as the same unknown code, drawing no text', () => {
      for (const input of ['XTXT_', 'XTXT_ab9', 'XTXT_123']) {
        const builder = new BlissSVGBuilder(input);
        expect(builder.warnings.map((w) => [w.code, w.source])).toEqual([['UNKNOWN_CODE', input]]);
        expect(builder.toJSON().groups[0].glyphs).toHaveLength(1);
        expect(builder.svgCode).not.toContain('<text');
        expect(filledPathPoints(builder.svgCode)).toEqual([]);
        expect(builder.toString()).toBe(input);
      }
    });

    it('reads the key before a letter with no built-in shape as one unknown code, not as a text', () => {
      expect(new BlissSVGBuilder('XTXT_hαllo').toJSON().groups[0].glyphs).toHaveLength(1);
      expect(new BlissSVGBuilder('XTXT_hαllo').svgCode).not.toBe(renderSvg('Xhαllo'));
      expect(new BlissSVGBuilder('XTXT_λ').toJSON().groups[0].glyphs).toHaveLength(1);
      expect(new BlissSVGBuilder('XTXT_λ').svgCode).not.toBe(renderSvg('Xλ'));
      expect(new BlissSVGBuilder('XTXT_λ').warnings.map((w) => [w.code, w.source])).toEqual([['UNKNOWN_CODE', 'XTXT_λ']]);
    });
  });

  describe('when letters drawn from built-in shapes are isolated from global state', () => {
    it('registers no XTXT_ key in the global definitions registry', () => {
      new BlissSVGBuilder('Xhéllo');
      const xtxtKeys = Object.keys(blissElementDefinitions).filter(k => k.startsWith('XTXT_'));
      expect(xtxtKeys).toHaveLength(0);
    });

    it('renders two builders with different letter inputs independently', () => {
      const builder1 = new BlissSVGBuilder('Xhéllo');
      const builder2 = new BlissSVGBuilder('Xwörld');
      expect(builder1.svgCode).toContain('<svg');
      expect(builder2.svgCode).toContain('<svg');
      expect(builder1.svgCode).not.toBe(builder2.svgCode);
    });
  });
});
