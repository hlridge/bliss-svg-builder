import { afterAll, beforeAll, describe, it, expect } from 'vitest';
import { BlissSVGBuilder } from '../src/index.js';

/**
 * Pins option-value quoting (rc.4 Chunk 11): an option VALUE carrying
 * DSL-significant characters (`;`, `]`, `[`, `|`, quotes, leading/trailing
 * whitespace) is emitted quoted by toString and re-parses to the same data,
 * on every surface (DSL input, setOptions, defaultOptions, the `;;` overlay
 * store) — closing the round-4 F2 scope injection, where a value like
 * `red;margin=2]||[color=blue` re-parsed as an UNWARNED global margin.
 *
 * Covers:
 * - A quoted `;`, and a `]` / `[` / `][` written by its spelling inside
 *   quote marks (`\u005D`, `\u005B`), do not truncate or split a bracket at
 *   the pre-pass or at option extraction.
 * - Emission quoting on both stored-string sites (toString serializeOptions
 *   and the parser's `;;`-overlay rebuild after a canvas-key strip).
 * - The injection contained on the API surfaces (setOptions, defaultOptions):
 *   value round-trips as data, no global key materializes, byte-identical
 *   SVG; the reload reports once that the value looks like two.
 * - One-pass normal form: any input spelling re-emits byte-stable from the
 *   first toString onward (single-quoted input normalizes to double quotes).
 * - Plain values stay byte-unchanged (no quoting churn).
 * - Unclosed-bracket inputs stay linear-time and fall through to the
 *   existing malformed/unknown warn paths.
 * - API/object overlay parity (review-fix): `applyIndicators` splits its
 *   `;`-list quote-aware, and a character-form prefix (`[opts]CODE`, no `>`)
 *   warns MISPLACED_CHARACTER_OPTION and strips at apply/construct time on
 *   the API and object surfaces exactly as the DSL `;;` store gate does.
 * - Escaped quotes combined with a spelled `]` in one value (both marks).
 *
 * Does NOT cover:
 * - The three spellings themselves, values where a backslash abuts the
 *   escaping, and how a `]` or `[` on its own between quote marks reads
 *   (the spelling these tests used before brackets were counted in pairs),
 *   see `BlissSVGBuilder.option-value-bracket-spellings.test.js`.
 * - Definition codeStrings carrying quoted values (`define({X: {codeString:
 *   '[data-t="a;b"]>B291;C8'}})`): the definition-ingestion split is
 *   quote-unaware (visible UNKNOWN_CODE, not silent) — same backlog row.
 * - `{`/`}` inside a value when the input also has a `{...}` text block:
 *   the greedy text-block match predates this (backlog text-overlay).
 * - Duplicate-bracket COUNTING with quote junk, see
 *   `BlissParser.bracket-options.test.js`.
 */
describe('BlissSVGBuilder option-value quoting', () => {
  const INJECTION = 'red;margin=2]||[color=blue';

  beforeAll(() => {
    BlissSVGBuilder.define({
      QVAL_INJDEF: { codeString: 'B291', defaultOptions: { color: INJECTION } },
    });
  });
  afterAll(() => {
    BlissSVGBuilder.removeDefinition('QVAL_INJDEF');
  });

  // Round-trips one hostile part-option value through toString and back;
  // returns the re-parsed value plus both emissions for fixpoint checks.
  const roundTripPartValue = (value) => {
    const b = new BlissSVGBuilder('B291;B81');
    b.glyph(0).part(1).setOptions({ 'data-t': value });
    const once = b.toString();
    const again = new BlissSVGBuilder(once);
    return {
      once,
      twice: again.toString(),
      value: again.toJSON().groups[0].glyphs[0].parts[1].options['data-t'],
      warnings: again.warnings.map((w) => w.code),
    };
  };

  describe('when a quoted value appears in DSL input', () => {
    it('parses a quoted ] in a global option value as data', () => {
      // regression: the title 'a]b' was once cut to '"a' at its bracket
      // (backlog gate case); a `]` on its own is written by its spelling
      const b = new BlissSVGBuilder('[svg-title="a\\u005Db"]||B291');
      expect(b.warnings).toEqual([]);
      expect(b.toJSON().options.svgTitle).toBe('a]b');
      expect(b.toString()).toBe('[svg-title="a\\u005Db"]||B291');
    });

    it('parses a single-quoted ] value and normalizes it to double quotes', () => {
      // pins the single-quote wrap: the spelling is read inside either mark
      const b = new BlissSVGBuilder("[data-t='a\\u005Db']>B291");
      expect(b.warnings).toEqual([]);
      expect(b.toJSON().groups[0].glyphs[0].parts[0].options['data-t']).toBe('a]b');
      expect(b.toString()).toBe('[data-t="a\\u005Db"]>B291');
    });

    it('keeps a quoted ; part-option value as one value through re-parse', () => {
      const b = new BlissSVGBuilder('[data-t="a;b"]>B291');
      expect(b.toJSON().groups[0].glyphs[0].parts[0].options['data-t']).toBe('a;b');
      expect(b.toString()).toBe('[data-t="a;b"]>B291');

      const again = new BlissSVGBuilder(b.toString());
      expect(again.toJSON().groups[0].glyphs[0].parts[0].options).toEqual({ 'data-t': 'a;b' });
      expect(again.toString()).toBe('[data-t="a;b"]>B291');
    });

    it('preserves leading whitespace in a quoted value across the round-trip', () => {
      const b = new BlissSVGBuilder('[svg-title=" hi"]||B291');
      expect(b.toJSON().options.svgTitle).toBe(' hi');
      expect(b.toString()).toBe('[svg-title=" hi"]||B291');
      expect(new BlissSVGBuilder(b.toString()).toJSON().options.svgTitle).toBe(' hi');
    });

    it('re-emits a pipe-bearing value quoted so it stays one value', () => {
      const b = new BlissSVGBuilder('[svg-title="a|b"]||B291');
      expect(b.toJSON().options.svgTitle).toBe('a|b');
      expect(b.toString()).toBe('[svg-title="a|b"]||B291');
    });

    it('parses a value containing ][ without splitting the bracket', () => {
      // companion to the counting pins in BlissParser.bracket-options.test.js:
      // the value itself survives, each bracket written by its spelling
      const b = new BlissSVGBuilder('[k="\\u005D\\u005B"]||B291');
      expect(b.warnings).toEqual([]);
      expect(b.toJSON().options.k).toBe('][');
      expect(b.toString()).toBe('[k="\\u005D\\u005B"]||B291');
    });

    it('keeps the first bracket value intact on a genuine duplicate', () => {
      const b = new BlissSVGBuilder('[k="a\\u005Db"][x=2]||B291');
      expect(b.warnings.map((w) => w.code)).toEqual(['MULTIPLE_OPTION_BRACKETS']);
      expect(b.toJSON().options.k).toBe('a]b');
      expect(b.toJSON().options.x).toBeUndefined();
    });

    it.each([
      ['[color=red]B291'],
      ['[grid]||B291'],
      ['[stroke-width=0.4]||B291'],
      ['[color=red]>B291;C8'],
    ])('leaves the plain-value input %s byte-unchanged', (input) => {
      const b = new BlissSVGBuilder(input);
      expect(b.warnings).toEqual([]);
      expect(b.toString()).toBe(input);
    });
  });

  describe('when an API-set option value carries DSL-significant characters', () => {
    it('contains the scope injection: the value stays data, no global key', () => {
      // regression: round-4 review F2 — this value re-parsed as an UNWARNED
      // global margin with a changed viewBox
      const b = new BlissSVGBuilder('B291');
      b.glyph(0).setOptions({ color: INJECTION });
      const emitted = b.toString();
      expect(emitted).toBe('[color="red;margin=2\\u005D||\\u005Bcolor=blue"]B291');

      const reparsed = new BlissSVGBuilder(emitted);
      // note: the value itself holds a `;` and the start of an option, which
      // is reported wherever it is read; nothing is refused or changed
      expect(reparsed.warnings.map((w) => w.code)).toEqual(['AMBIGUOUS_OPTION_VALUE']);
      expect(reparsed.toJSON().options.margin).toBeUndefined();
      expect(reparsed.toJSON().groups[0].glyphs[0].options.color).toBe(INJECTION);
      expect(reparsed.svgCode).toBe(b.svgCode);
    });

    it('contains the injection when it arrives via defaultOptions', () => {
      const b = new BlissSVGBuilder('B291');
      b.addGlyph('QVAL_INJDEF');
      const emitted = b.toString();
      // re-pinned at C23 (D4): an alias's options sit on the part it draws, so
      // the quoted value is written in a part bracket
      expect(emitted).toBe('B291/[color="red;margin=2\\u005D||\\u005Bcolor=blue"]>B291');

      const reparsed = new BlissSVGBuilder(emitted);
      // note: the value itself holds a `;` and the start of an option, which
      // is reported wherever it is read; nothing is refused or changed
      expect(reparsed.warnings.map((w) => w.code)).toEqual(['AMBIGUOUS_OPTION_VALUE']);
      expect(reparsed.toJSON().options.margin).toBeUndefined();
      expect(reparsed.svgCode).toBe(b.svgCode);
    });

    it.each([
      ['a;b'],
      ['a]b'],
      ['a[b'],
      ['a|b'],
      ['say "hi"'],
      [' leading'],
      ['trailing '],
      ["a'b"],
    ])('round-trips the part-option value %j as data', (value) => {
      const r = roundTripPartValue(value);
      expect(r.value).toBe(value);
      expect(r.warnings).toEqual([]);
      expect(r.twice).toBe(r.once);
    });

    it('leaves numeric and plain string values unquoted', () => {
      const b = new BlissSVGBuilder('B291;B81');
      b.glyph(0).part(1).setOptions({ 'data-n': 5, 'data-s': 'plain' });
      expect(b.toString()).toBe('B291;[data-n=5;data-s=plain]>B81');
    });
  });

  describe('when the overlay store rebuilds after a canvas-key strip', () => {
    it('re-emits the kept quoted value quoted', () => {
      // pins the rebuild emission path: kept keys used to re-serialize raw,
      // so 'a;b' became data-t=a plus a stray bare key b on the next parse
      const b = new BlissSVGBuilder('B303;;[margin=2;data-t="a;b"]>B81');
      expect(b.warnings.map((w) => w.code)).toEqual(['MISPLACED_GLOBAL_OPTION']);
      expect(b.toString()).toBe('B303;;[data-t="a;b"]>B81');

      const again = new BlissSVGBuilder(b.toString());
      expect(again.warnings).toEqual([]);
      expect(again.toString()).toBe('B303;;[data-t="a;b"]>B81');
    });

    it('stores a clean quoted ; value verbatim', () => {
      // control (SIB-2 verbatim store): nothing dropped, no rebuild
      const b = new BlissSVGBuilder('B303;;[data-t="a;b"]>B81');
      expect(b.warnings).toEqual([]);
      expect(b.toString()).toBe('B303;;[data-t="a;b"]>B81');
    });

    it('does not misread a quoted ] value as a character-form bracket', () => {
      // pins the overlay char-form prefix match on a value that holds a `]`:
      // a part option validly placed is not reported as
      // MISPLACED_CHARACTER_OPTION
      const b = new BlissSVGBuilder('B303;;[data-t="a\\u005Db"]>B81');
      expect(b.warnings).toEqual([]);
      expect(b.toString()).toBe('B303;;[data-t="a\\u005Db"]>B81');
      expect(b.svgCode).toContain('data-t=');
    });

    it('does not misread a quoted ]> value as the bracket end', () => {
      // pins the overlay part-form prefix match on a value that holds `]>`
      const b = new BlissSVGBuilder('B303;;[data-t="a\\u005D>b"]>B81');
      expect(b.warnings).toEqual([]);
      expect(b.toString()).toBe('B303;;[data-t="a\\u005D>b"]>B81');
      expect(b.svgCode).toContain('data-t=');
    });

    it('strips the gated key without cutting a quoted ]> value', () => {
      // pins the part-form matcher ON the rebuild path: the rebuild writes
      // the kept value by its spelling again and re-emits no mangled
      // fragment; on a clean bracket a mutant there is masked by the
      // nothing-dropped verbatim return
      const b = new BlissSVGBuilder('B303;;[margin=2;data-t="a\\u005D>b"]>B81');
      expect(b.warnings.map((w) => w.code)).toEqual(['MISPLACED_GLOBAL_OPTION']);
      expect(b.toString()).toBe('B303;;[data-t="a\\u005D>b"]>B81');
      expect(new BlissSVGBuilder(b.toString()).warnings).toEqual([]);
    });
  });

  describe('when quoted values reach the overlay through the API or object input', () => {
    it.each([
      ['[data-t="a\\u005Bb"]>B81', 'a[b'],
      // note: the `;` inside a pair of brackets parts nothing
      ['[data-t=a[b;c]d]>B81', 'a[b;c]d'],
    ])('splits the API indicator list %s;B86 on its top-level ; only, not inside the value', (first, value) => {
      // regression: external review of ce80c1b, F1 — a '[' inside the value
      // held the bracket depth open across the real separator and two
      // indicators stored as ONE code (rendered only the first; svg changed
      // after round-trip)
      const api = new BlissSVGBuilder('B303');
      api.group(0).applyIndicators(`${first};B86`);
      expect(api.warnings).toEqual([]);
      expect(api.toJSON().groups[0].wordIndicators.codes).toEqual([first, 'B86']);
      expect(api.toString()).toBe(`B303;;${first};B86`);

      const dsl = new BlissSVGBuilder(`B303;;${first};B86`);
      expect(api.svgCode).toBe(dsl.svgCode);
      expect(api.svgCode).toContain(`data-t="${value}"`);
      expect(new BlissSVGBuilder(api.toString()).svgCode).toBe(api.svgCode);
    });

    it('honors an escaped quote inside an API value when splitting', () => {
      // pins that an escaped quote mark inside the value ends nothing: the
      // value runs on to its closing mark and the real ; separator parts the
      // list (it once came out as one joined code)
      const api = new BlissSVGBuilder('B303');
      api.group(0).applyIndicators('[data-t="a\\"\\u005Bb"]>B81;B86');
      expect(api.warnings).toEqual([]);
      expect(api.toJSON().groups[0].wordIndicators.codes)
        .toEqual(['[data-t="a\\"\\u005Bb"]>B81', 'B86']);
      expect(api.toString()).toBe('B303;;[data-t="a\\"\\u005Bb"]>B81;B86');
      expect(api.svgCode).toContain('data-t="a&quot;[b"');
    });

    it('keeps a quoted ; inside an API option value as one value', () => {
      // F1 companion: the quote-blind split cut INSIDE the value, so both
      // fragments rejected as unknown codes
      const api = new BlissSVGBuilder('B303');
      api.group(0).applyIndicators('[data-t="a\\u005D;b"]>B81');
      expect(api.warnings).toEqual([]);
      expect(api.toJSON().groups[0].wordIndicators.codes).toEqual(['[data-t="a\\u005D;b"]>B81']);
      expect(api.toString()).toBe('B303;;[data-t="a\\u005D;b"]>B81');
      expect(api.svgCode).toBe(new BlissSVGBuilder('B303;;[data-t="a\\u005D;b"]>B81').svgCode);
      expect(api.svgCode).toContain('data-t="a];b"');
    });

    it('warns and strips a character-form prefix at apply time, like the DSL', () => {
      // regression: external review of ce80c1b, F2 — the quote-aware bare-code
      // lookup made the API silently STORE an inert char-form prefix that only
      // a later DSL reparse warned about; the DSL warns + strips immediately
      const api = new BlissSVGBuilder('B303');
      api.group(0).applyIndicators('[data-t="a\\u005Db"]B81');
      expect(api.warnings.map((w) => w.code)).toEqual(['MISPLACED_CHARACTER_OPTION']);
      expect(api.toJSON().groups[0].wordIndicators.codes).toEqual(['B81']);
      expect(api.toString()).toBe('B303;;B81');
      expect(api.svgCode).toBe(new BlissSVGBuilder('B303;;B81').svgCode);
    });

    it('applies the same char-form rule to a plain unquoted prefix', () => {
      // the plain spelling was silently accepted even before ce80c1b; the
      // shared strip closes the whole DSL/API asymmetry, not just the
      // newly-reachable quoted form
      const api = new BlissSVGBuilder('B303');
      api.group(0).applyIndicators('[color=red]B81');
      expect(api.warnings.map((w) => w.code)).toEqual(['MISPLACED_CHARACTER_OPTION']);
      // pins which of the two the report names as the bracket and which as the code
      expect(api.warnings[0].message).toBe('applyIndicators(\'[color=red]B81\'): character option ([color=red]) ignored on the word indicator "B81": a ;; code has no character to style. Use [color=red]>B81 to style the indicator part.');
      expect(api.toString()).toBe('B303;;B81');
    });

    it('gates a char-form prefix arriving through object input', () => {
      const base = new BlissSVGBuilder('B303;;B81').toJSON();
      base.groups[0].wordIndicators.codes = ['[data-t="a\\u005Db"]B81'];
      const b = new BlissSVGBuilder(base);
      expect(b.warnings.map((w) => w.code)).toEqual(['MISPLACED_CHARACTER_OPTION']);
      expect(b.toString()).toBe('B303;;B81');
    });
  });

  describe('when an escaped quote and a quoted ] combine in one value', () => {
    it('round-trips an escaped apostrophe next to a quoted ]', () => {
      // pins the escaped mark inside a single-quoted value: a reader that
      // ends the value at the escaped mark loses the rest of it (external
      // review of ce80c1b, note 3)
      const b = new BlissSVGBuilder("[svg-title='it\\'s \\u005D okay']||B291");
      expect(b.warnings).toEqual([]);
      expect(b.toJSON().options.svgTitle).toBe("it's ] okay");
      expect(b.toString()).toBe('[svg-title="it\'s \\u005D okay"]||B291');
      expect(new BlissSVGBuilder(b.toString()).toJSON().options.svgTitle).toBe("it's ] okay");
    });

    it('round-trips an escaped double quote next to a quoted ]', () => {
      // pins the escaped mark inside a double-quoted value symmetrically
      const b = new BlissSVGBuilder('[k="it\\"s \\u005D ok"]||B291');
      expect(b.warnings).toEqual([]);
      expect(b.toJSON().options.k).toBe('it"s ] ok');
      expect(b.toString()).toBe('[k="it\\"s \\u005D ok"]||B291');
    });
  });

  describe('when a bracket never closes', () => {
    it('tokenizes a pathological quote run in linear time', () => {
      // pins the atomic-lookahead form of the bracket-content grammar: the
      // plain alternation backtracks exponentially here (hours at this size),
      // so a mutant reverting it fails this test by timeout
      const b = new BlissSVGBuilder('[' + '"'.repeat(200) + 'B291');
      expect(b.warnings.length).toBeGreaterThan(0);
    });

    it('falls through to the malformed-options path when the only ] is quoted', () => {
      // an unclosed bracket whose ] sits inside a complete quoted span does
      // not tokenize; the global-options arm warns and drops it, as before
      const b = new BlissSVGBuilder('[k="]"||B291');
      expect(b.warnings.map((w) => w.code)).toEqual(['MALFORMED_GLOBAL_OPTIONS']);
      expect(b.svgCode).toBe(new BlissSVGBuilder('B291').svgCode);
    });
  });
});
