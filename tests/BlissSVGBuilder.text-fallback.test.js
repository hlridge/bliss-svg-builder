import { describe, it, expect } from 'vitest';
import { hasPathData, createTextFallbackGlyph } from '../src/lib/bliss-shape-creators.js';
import { BlissSVGBuilder } from '../src/index.js';
import { filledPathPoints, furthestApart } from './utils/flatten-path.js';
import { blissElementDefinitions } from '../src/lib/bliss-element-definitions.js';

/**
 * Pins the text-fallback rendering path: characters with hardcoded SVG path
 * data render via <path>; a run holding a character without is one character,
 * drawn as a text of its letters is (where nothing draws a letter, a box for
 * it and a warning, see `BlissSVGBuilder.x-letters-without-shapes.test.js`).
 * The boundary is `hasPathData`, the fallback constructor is
 * `createTextFallbackGlyph`, and the user-visible surface is the X-prefix
 * DSL (Xhello, Xα, Xc/Xa/Xf/Xé, Xhello//Xpiǎ).
 *
 * Covers:
 * - `hasPathData` predicate across the hardcoded character set (ASCII a-z /
 *   A-Z, Swedish å/ä/ö/Å/Ä/Ö, Latin Extended é/ñ/ü/ç, Cyrillic) and outside
 *   it (Greek, CJK).
 * - `createTextFallbackGlyph` shape: getPath emits the letters as filled
 *   shapes in the color; single-char glyphs carry `char` + `glyphCode`,
 *   multi-char glyphs carry only an alias-style `codeName` (`XTXT_<str>`).
 * - Builder rendering of X-prefixed multi-character strings (Xhello → 5
 *   paths, Xα → 1 box, Xcafé → 4 paths) and explicit X-code sequences
 *   joined by `/` (Xh/Xα/Xl/Xl/Xo collapses to 1 character since one char lacks
 *   hardcoded data; Xh/Xe/Xl/Xl/Xo → 5 paths).
 * - Hardcoded diacritic letters (é/ñ/ü/ç/å/Å) render as <path>, never
 *   <text>; kerning is intact (monotonically increasing x-coordinates
 *   across the glyphs of Xcafé).
 * - Letters of the wider Latin blocks with no hardcoded data (Xǎ, Xǔ, Xḿ;
 *   mid-word Xpiǎ; cross-word Xhello//Xpiǎ) render as one character each,
 *   with a box for the letter, beside the paths of an outlined word.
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
 *   expanded glyph; an all-fallback run stays one glyph); an option-prefixed
 *   member of an X-sequence stands alone instead of merging into the
 *   whole-run fallback. A `;`-part slot routes the one-glyph answer
 *   (`B291;Xλ`) and still refuses a word (`B291;Xab`).
 * - The internal routing key naming letters that all have outlines
 *   (`XTXT_hello`, `XTXT_a`) read as those letters: the same picture,
 *   warnings and save as the plain letters, alone, in a part slot and
 *   before a `;` part.
 * - XTXT_ singleton isolation: rendering a text-fallback input does not
 *   leak `XTXT_` keys into the global definitions registry, and two
 *   builders with different XTXT_ inputs render independently.
 *
 * Does NOT cover:
 * - XTXT_ round-trip through `toJSON` (the rendered-SVG-identity contract),
 *   see `BlissSVGBuilder.round-trip.test.js` describe-path
 *   `... > when XTXT_ inputs round-trip through toJSON`.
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
  const firstMx = (d) => {
    const m = d.match(/M(-?\d+\.?\d*),/);
    return m ? parseFloat(m[1]) : null;
  };

  describe('when checking hasPathData for individual characters', () => {
    it('reports true for hardcoded ASCII lowercase characters', () => {
      expect(hasPathData('a')).toBe(true);
      expect(hasPathData('z')).toBe(true);
      expect(hasPathData('m')).toBe(true);
    });

    it('reports true for hardcoded ASCII uppercase characters', () => {
      expect(hasPathData('A')).toBe(true);
      expect(hasPathData('Z')).toBe(true);
    });

    it('reports true for hardcoded Swedish characters (å/ä/ö/Å/Ä/Ö)', () => {
      expect(hasPathData('å')).toBe(true);
      expect(hasPathData('ä')).toBe(true);
      expect(hasPathData('ö')).toBe(true);
      expect(hasPathData('Å')).toBe(true);
      expect(hasPathData('Ä')).toBe(true);
      expect(hasPathData('Ö')).toBe(true);
    });

    it('reports false for characters not in the hardcoded set', () => {
      expect(hasPathData('α')).toBe(false); // Greek alpha
      expect(hasPathData('β')).toBe(false); // Greek beta
      expect(hasPathData('漢')).toBe(false); // Chinese
      expect(hasPathData('あ')).toBe(false); // Japanese hiragana
    });

    it('reports true for hardcoded Latin Extended characters', () => {
      expect(hasPathData('é')).toBe(true);
      expect(hasPathData('ñ')).toBe(true);
      expect(hasPathData('ü')).toBe(true);
      expect(hasPathData('ç')).toBe(true);
    });

    it('reports true for hardcoded Cyrillic characters', () => {
      expect(hasPathData('я')).toBe(true);
      expect(hasPathData('б')).toBe(true);
      expect(hasPathData('Ж')).toBe(true);
    });
  });

  describe('when creating a text fallback glyph directly', () => {
    it('returns a glyph object with required properties for a single character', () => {
      const glyph = createTextFallbackGlyph('é');
      expect(glyph).toHaveProperty('getPath');
      expect(glyph).toHaveProperty('width');
      expect(glyph).toHaveProperty('height');
      expect(glyph).toHaveProperty('isExternalGlyph', true);
      expect(glyph).toHaveProperty('char', 'é');
    });

    it('emits the letter from getPath as a filled shape, not a text element', () => {
      const glyph = createTextFallbackGlyph('é');
      const pathOutput = glyph.getPath(0, 0, {});
      // closes the path of lines it is written into, and opens the next
      expect(pathOutput).toMatch(/^"\/><path stroke="none" fill="#000000" d="M[^"]+"\/><path d="$/);
      expect(pathOutput).not.toContain('<text');
    });

    it('applies the color option to the rendered text element', () => {
      const glyph = createTextFallbackGlyph('ñ');
      const pathOutput = glyph.getPath(0, 0, { color: 'red' });
      expect(pathOutput).toContain('fill="red"');
    });

    it('exposes only an alias-style codeName (no char, no glyphCode) for multi-character strings', () => {
      const glyph = createTextFallbackGlyph('héllo');
      const pathOutput = glyph.getPath(0, 0, {});
      expect(pathOutput).toMatch(/^"\/><path stroke="none" fill="#000000" d="M[^"]+"\/><path d="$/);
      // Multi-char text fallback isn't a single glyph: no `char`, no
      // `glyphCode`. Identity is carried by an alias-style `codeName`.
      expect(glyph.char).toBeUndefined();
      expect(glyph.glyphCode).toBeUndefined();
      expect(glyph.codeName).toBe('XTXT_héllo');
    });
  });

  describe('when rendering X-prefixed multi-character strings via the builder', () => {
    it('renders Xhello as five path elements (all chars have hardcoded data)', () => {
      const svg = renderSvg('Xhello');
      expect(svg).not.toContain('<text');
      expect(externalGlyphPaths(svg)).toHaveLength(5);
    });

    it('renders Xhéllo as five path elements (é has hardcoded data)', () => {
      const svg = renderSvg('Xhéllo');
      expect(svg).not.toContain('<text');
      expect(externalGlyphPaths(svg)).toHaveLength(5);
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
      expect(paths).toHaveLength(5);
      const xCoords = paths.map(m => firstMx(m[1]));
      for (let i = 1; i < xCoords.length; i++) {
        expect(xCoords[i]).toBeGreaterThan(xCoords[i - 1]);
      }
    });
  });

  describe('when rendering explicit X-code sequences joined by /', () => {
    it('renders Xh/Xα/Xl/Xl/Xo as one character since one char lacks hardcoded data', () => {
      const builder = new BlissSVGBuilder('Xh/Xα/Xl/Xl/Xo');
      const svg = builder.svgCode;
      expect(builder.toJSON().groups[0].glyphs).toHaveLength(1);
      expect(svg).toBe(renderSvg('Xhαllo'));
      expect(svg).not.toContain('<text');
      // the four letters with shapes in one filled path, and the box of α
      expect(externalGlyphPaths(svg)).toHaveLength(1);
      expect(svg.match(/h2v4h-2z/g)).toHaveLength(1);
    });

    it('renders Xh/Xe/Xl/Xl/Xo as five path elements when all chars have hardcoded data', () => {
      const svg = renderSvg('Xh/Xe/Xl/Xl/Xo');
      expect(svg).not.toContain('<text');
      expect(externalGlyphPaths(svg)).toHaveLength(5);
    });

    it('renders Xc/Xa/Xf/Xé as four path elements (é has hardcoded data)', () => {
      const svg = renderSvg('Xc/Xa/Xf/Xé');
      expect(svg).not.toContain('<text');
      expect(externalGlyphPaths(svg)).toHaveLength(4);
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
      expect(paths).toHaveLength(4);
      const xCoords = paths.map(m => firstMx(m[1]));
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

    it('renders Xpiǎ as one character when one mid-word char lacks hardcoded data', () => {
      const builder = new BlissSVGBuilder('Xpiǎ');
      expect(builder.warnings.map((w) => [w.code, w.source])).toEqual([['MISSING_LETTER_SHAPES', '!piǎ!']]);
      expect(builder.toJSON().groups[0].glyphs).toHaveLength(1);
      // p and i in one filled path, then the box of ǎ
      expect(externalGlyphPaths(builder.svgCode)).toHaveLength(1);
      expect(builder.svgCode.match(/h2v4h-2z/g)).toHaveLength(1);
      expect(builder.toString()).toBe('!piǎ!');
    });

    it('renders Xhello//Xpiǎ as paths for the hardcoded word and one character for the fallback word', () => {
      const builder = new BlissSVGBuilder('Xhello//Xpiǎ');
      expect(builder.warnings.map((w) => [w.code, w.source])).toEqual([['MISSING_LETTER_SHAPES', '!piǎ!']]);
      // five letters of the outlined word, then p and i of the other in one path
      expect(externalGlyphPaths(builder.svgCode)).toHaveLength(6);
      expect(builder.toJSON().groups[1].glyphs).toHaveLength(1);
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

    it('keeps an all-fallback run as one styled text glyph', () => {
      const b = new BlissSVGBuilder('[color=green]Xλμ');
      expect(b.warnings.map((w) => [w.code, w.source])).toEqual([['MISSING_LETTER_SHAPES', '!λμ!']]);
      expect(b.toJSON().groups[0].glyphs).toHaveLength(1);
      expect(b.svgCode.match(/h2v4h-2z/g)).toHaveLength(2);
      expect(b.svgCode).toContain('green');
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
    it('stands alone instead of merging into the whole-run fallback', () => {
      const b = new BlissSVGBuilder('Xa/[color=green]Xλ/Xb');
      expect(b.warnings.map((w) => [w.code, w.source])).toEqual([['MISSING_LETTER_SHAPES', '!λ!']]);
      // a and b stay outlined paths; only the styled λ falls back, to its box
      expect(b.toJSON().groups[0].glyphs).toHaveLength(3);
      expect(b.svgCode.match(/h2v4h-2z/g)).toHaveLength(1);
      expect(externalGlyphPaths(b.svgCode).length).toBeGreaterThanOrEqual(2);
      expect(new BlissSVGBuilder(b.toString()).svgCode).toBe(b.svgCode);
    });
  });

  describe('when an X-code sits in a ;-part slot', () => {
    // This describe used to pin the opposite: `B291;Xλ` warned UNKNOWN_CODE
    // because the part slot never routed X codes at all. That was a routing
    // hole rather than a contract (the very same glyph was reachable by
    // writing `B291;XTXT_λ`), and it became visibly asymmetric once a `;`-part
    // was legalized ON a one-glyph run. The part slot now asks the shared run
    // grammar for the ONE-glyph answer; the word answer still fails, which is
    // the boundary this describe really guards.
    it('routes a fallback letter to the text glyph', () => {
      const b = new BlissSVGBuilder('B291;Xλ');
      expect(b.warnings.map((w) => [w.code, w.source])).toEqual([['MISSING_LETTER_SHAPES', '!λ!']]);
      expect(b.svgCode).toContain('h2v4h-2z');
      expect(b.svgCode).toBe(new BlissSVGBuilder('B291;XTXT_λ').svgCode);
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

    it('still ingests a legal text-fallback code arriving from a real toJSON', () => {
      for (const input of ['Xλ', 'Xhαllo', 'XTXT_hi']) {
        const direct = new BlissSVGBuilder(input);
        // a letter with no shape is reported, and the same from the save
        expect(direct.warnings.map((w) => w.code)).toEqual(input === 'XTXT_hi' ? [] : ['MISSING_LETTER_SHAPES']);
        const rebuilt = new BlissSVGBuilder(direct.toJSON());
        expect(rebuilt.warnings).toEqual(direct.warnings);
        expect(rebuilt.svgCode).toBe(direct.svgCode);
      }
    });

    it('leaves an all-outlined run routed to text, the one divergence still open', () => {
      // `XOH` renders two outlined letters when written and one text glyph when
      // authored as object data. That is the separate "should authored object
      // data accept DSL shorthand" question, deliberately untouched here;
      // pinned so a later change to it is a decision, not a side effect.
      expect(authored('XOH').warnings).toEqual([]);
      // one character set as the text of the two letters, against two characters
      expect(authored('XOH').toJSON().groups[0].glyphs).toHaveLength(1);
      expect(new BlissSVGBuilder('XOH').toJSON().groups[0].glyphs).toHaveLength(2);
      expect(authored('XOH').svgCode).not.toBe(new BlissSVGBuilder('XOH').svgCode);
    });
  });

  describe('when the internal routing key names letters that all have outlines', () => {
    // The text fallback exists for letters that CANNOT be drawn from outlines, so
    // naming it for letters that can asks for nothing the outlines do not already
    // give. Reading it as those letters is what makes it round-trip: the key is
    // never serialized, so `XTXT_hello` came back as `Xhello` and reparsed as five
    // outlined letters, a different picture with no warning. (GH #19 fold-in.)
    it('renders the outlined letters rather than one text element', () => {
      const builder = new BlissSVGBuilder('XTXT_hello');
      expect(builder.toJSON().groups[0].glyphs).toHaveLength(5);
      expect(builder.svgCode).not.toContain('<text');
      expect(builder.warnings).toEqual([]);
    });

    it('draws the same picture as the letters written plainly', () => {
      expect(new BlissSVGBuilder('XTXT_hello').svgCode)
        .toBe(new BlissSVGBuilder('Xhello').svgCode);
      expect(new BlissSVGBuilder('B291/XTXT_hello').svgCode)
        .toBe(new BlissSVGBuilder('B291/Xhello').svgCode);
    });

    it('survives a round trip that it used to fail', () => {
      for (const input of ['XTXT_hello', 'XTXT_a', 'B291/XTXT_hello', 'Xb/XTXT_a']) {
        const builder = new BlissSVGBuilder(input);
        expect(new BlissSVGBuilder(builder.toString()).svgCode).toBe(builder.svgCode);
      }
    });

    it('reads the key the same way inside a definition code string', () => {
      BlissSVGBuilder.define({ TXTALLOUTLINED: { codeString: 'XTXT_hello' } });
      try {
        const builder = new BlissSVGBuilder('TXTALLOUTLINED');
        expect(builder.toJSON().groups[0].glyphs).toHaveLength(5);
        expect(builder.svgCode).toBe(new BlissSVGBuilder('Xhello').svgCode);
      } finally {
        BlissSVGBuilder.removeDefinition('TXTALLOUTLINED');
      }
    });

    it('refuses a part composition the same way the written letters do', () => {
      // one glyph accepts a `;` part and a word refuses it, so reading the key
      // as letters has to change this answer too or the two spellings diverge
      const key = new BlissSVGBuilder('XTXT_hello;C8');
      const written = new BlissSVGBuilder('Xhello;C8');
      expect(key.warnings.map(w => w.code)).toEqual(written.warnings.map(w => w.code));
      expect(key.warnings.map(w => w.code)).toContain('WORD_AS_PART');
      expect(key.svgCode).toBe(written.svgCode);
    });

    it.each([
      ['XTXT_a;B86', 'Xa;B86'],
      ['XTXT_ab;B86', 'Xab;B86'],
    ])('saves %s as %s saves, the letters the key names', (key, written) => {
      // pins the key read as its letters where a part follows it: a survivor
      // of the 2026-11 stryker run kept the key as written there
      expect(new BlissSVGBuilder(key).toJSON()).toEqual(new BlissSVGBuilder(written).toJSON());
    });

    it('refuses to be a part composition, the same way the written letters are', () => {
      // the `;`-part slot never sees the written-token pass (that pattern is
      // anchored to a glyph boundary), so it has to read the key itself or the
      // two disagree: this rendered a text part silently and reloaded as the
      // failure below, changing the picture with nothing said
      const key = new BlissSVGBuilder('B291;XTXT_hello');
      const written = new BlissSVGBuilder('B291;Xhello');
      expect(key.warnings.map(w => w.code)).toEqual(written.warnings.map(w => w.code));
      expect(key.warnings.map(w => w.code)).toContain('WORD_AS_PART');
      expect(key.svgCode).toBe(written.svgCode);
      expect(new BlissSVGBuilder(key.toString()).svgCode).toBe(key.svgCode);
    });

    it('is still a usable part when it names one letter', () => {
      const key = new BlissSVGBuilder('B291;XTXT_a');
      expect(key.warnings).toEqual([]);
      expect(key.svgCode).toBe(new BlissSVGBuilder('B291;Xa').svgCode);
    });

    it('leaves a payload the grammar does not call outlined letters alone', () => {
      // the boundary that decides whether the key is eaten at all: a digit or an
      // empty payload is not letters, so the key is what it has always been
      for (const input of ['XTXT_', 'XTXT_ab9', 'XTXT_123']) {
        const builder = new BlissSVGBuilder(input);
        expect(builder.warnings).toEqual([]);
        // still one character, with the ink of the text after the key (which
        // is one character and one path a letter)
        expect(builder.toJSON().groups[0].glyphs).toHaveLength(1);
        const text = renderSvg(`!${input.slice(5)}!`);
        expect(builder.svgCode).not.toContain('<text');
        expect(furthestApart(filledPathPoints(builder.svgCode), filledPathPoints(text))).toBeLessThan(0.00021);
      }
    });

    it('leaves a key holding any letter without an outline as one text glyph', () => {
      // the whole point of the key: XTXT_hαllo still needs it, and α is why
      expect(new BlissSVGBuilder('XTXT_hαllo').toJSON().groups[0].glyphs).toHaveLength(1);
      expect(new BlissSVGBuilder('XTXT_hαllo').svgCode).toBe(renderSvg('Xhαllo'));
      expect(new BlissSVGBuilder('XTXT_λ').toJSON().groups[0].glyphs).toHaveLength(1);
      expect(new BlissSVGBuilder('XTXT_λ').svgCode).toBe(renderSvg('Xλ'));
    });
  });

  describe('when XTXT_ inputs are isolated from global state', () => {
    it('does not leak XTXT_ keys into the global definitions registry', () => {
      new BlissSVGBuilder('Xhéllo');
      const xtxtKeys = Object.keys(blissElementDefinitions).filter(k => k.startsWith('XTXT_'));
      expect(xtxtKeys).toHaveLength(0);
    });

    it('renders two builders with different XTXT_ inputs independently', () => {
      const builder1 = new BlissSVGBuilder('Xhéllo');
      const builder2 = new BlissSVGBuilder('Xwörld');
      expect(builder1.svgCode).toContain('<svg');
      expect(builder2.svgCode).toContain('<svg');
      expect(builder1.svgCode).not.toBe(builder2.svgCode);
    });
  });
});
