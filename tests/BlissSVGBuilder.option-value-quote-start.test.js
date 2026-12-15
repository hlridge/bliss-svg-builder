import { describe, it, expect } from 'vitest';
import { BlissSVGBuilder } from '../src/index.js';

/**
 * Pins what a quote is in an option bracket: a value is quoted when its first
 * character is a quote mark (behind the first `=` of its entry, whitespace
 * skipped) and the next mark of that kind ends the value. Any other quote
 * mark is an ordinary character, so an apostrophe in a value, at its start or
 * inside it, cannot pair with a later one and take what lies between them.
 *
 * Covers:
 * - An apostrophe or an inch mark inside an unquoted value at every scope
 *   (global, word, character, part) and in the `;;` list: each bracket ends
 *   at its own `]` and nothing written between two brackets is taken.
 * - The scanner that sets texts and caption blocks aside reads the same: a
 *   text or a block written behind such a bracket is still found.
 * - A quote mark behind other characters of a value, behind a later `=`, in
 *   a bare key and in a key protects no `;` and no `]`.
 * - The count of brackets written at one scope reads the same.
 * - The `;` list given to `applyIndicators` is split as the string is, also
 *   around a quote mark that never closes, a second `[` inside a bracket and
 *   a `[` that opens no bracket.
 * - A value that starts with a quote mark whose partner does not end the
 *   value: no quote, whether the partner stands in a later bracket or in the
 *   value itself.
 * - Controls: a value wrapped in a pair of quote marks still protects `;`
 *   and `]`, in the first entry and in a later one, with whitespace around
 *   it, in either kind of quote.
 *
 * Does NOT cover:
 * - What becomes of a value that starts with a quote mark and is not one
 *   wrapped value (its option is refused; here only where its bracket ends is
 *   pinned), and the report on two brackets read as one quoted value
 *   (`[caption='tis]|B313//[caption=the dogs']|B291`), see
 *   `BlissSVGBuilder.option-value-quote-reports.test.js`.
 * - The round-trip of quoted values and what the writer quotes, see
 *   `BlissSVGBuilder.option-value-quoting.test.js`.
 * - The brackets the scanner finds on generated strings, see
 *   `bliss-text-scanner.property.test.js`.
 * - Counting duplicate brackets otherwise, see
 *   `BlissParser.bracket-options.test.js`.
 */
describe('BlissSVGBuilder option-value quote start', () => {
  const sources = (builder) => builder.warnings.map((warning) => `${warning.code} ${warning.source}`);
  const partsOf = (builder) => builder.toJSON().groups[0].glyphs[0].parts;

  describe('when an apostrophe stands inside an unquoted value', () => {
    it('reads two captions written as word options like the two blocks', () => {
      // regression: the two apostrophes paired across the brackets, the input
      // was read as one word and B313 was lost with no warning
      const options = new BlissSVGBuilder("[caption=it's]|B313//[caption=don't]|B291");
      const blocks = new BlissSVGBuilder("B313{it's}//B291{don't}");
      expect(options.warnings).toEqual([]);
      expect(options.toString()).toBe("B313{it's}//B291{don't}");
      expect(options.toJSON()).toEqual(blocks.toJSON());
      expect(options.svgCode).toBe(blocks.svgCode);
    });

    it('keeps the word written behind a global value with an apostrophe', () => {
      // regression: the second word was lost with its bracket
      const builder = new BlissSVGBuilder("[caption=Karl's]||B313{it's}//[color=red]|B291");
      const words = builder.toJSON().groups.filter((group) => group.glyphs[0].codeName);
      expect(words.map((word) => word.glyphs[0].codeName)).toEqual(['B313', 'B291']);
      expect(words[1].options).toEqual({ color: 'red' });
    });

    it('reads a global value with an apostrophe as that value', () => {
      const builder = new BlissSVGBuilder("[svg-title=Karl's]||B313//[svg-title=don't]|B291");
      expect(builder.toJSON().options.svgTitle).toBe("Karl's");
      expect(builder.toString()).toMatch(/^\[svg-title="Karl's"\]\|\|B313\/\//);
    });

    it('reads one value on each of two characters', () => {
      const builder = new BlissSVGBuilder("[data-t=it's]B313/[data-t=don't]B291");
      expect(builder.warnings).toEqual([]);
      expect(builder.toJSON().groups[0].glyphs.map((glyph) => glyph.options)).toEqual([
        { 'data-t': "it's" },
        { 'data-t': "don't" },
      ]);
    });

    it('reads one value on each of two parts', () => {
      const builder = new BlissSVGBuilder("B291;[data-t=it's]>C8;[data-t=don't]>B81");
      expect(builder.warnings).toEqual([]);
      expect(partsOf(builder).map((part) => [part.codeName, part.options])).toEqual([
        ['B291', undefined],
        ['C8', { 'data-t': "it's" }],
        ['B81', { 'data-t': "don't" }],
      ]);
    });

    it('reads two indicators in the list a ;; opens', () => {
      const builder = new BlissSVGBuilder("B313;;[data-t=it's]>B81;[data-t=don't]>B86");
      expect(builder.warnings).toEqual([]);
      expect(builder.toJSON().groups[0].wordIndicators.codes)
        .toEqual(["[data-t=it's]>B81", "[data-t=don't]>B86"]);
    });

    it('reads a foot mark and an inch mark in each of two captions', () => {
      const builder = new BlissSVGBuilder(`[caption=5' 10"]|B313//[caption=6' 2"]|B291`);
      expect(builder.warnings).toEqual([]);
      expect(builder.toString()).toBe(`B313{5' 10"}//B291{6' 2"}`);
    });
  });

  describe('when a text or a caption block follows a value with an apostrophe', () => {
    it('finds the inline text written behind the bracket', () => {
      const options = new BlissSVGBuilder("[caption=it's]|!don't!/B313//[caption=o'clock]|B291");
      const blocks = new BlissSVGBuilder("!don't!/B313{it's}//B291{o'clock}");
      expect(options.warnings).toEqual([]);
      expect(options.toJSON()).toEqual(blocks.toJSON());
      expect(options.svgCode).toBe(blocks.svgCode);
    });

    it('finds the caption block written behind the character', () => {
      const builder = new BlissSVGBuilder("[data-t=it's]B313{don't}");
      const group = builder.toJSON().groups[0];
      expect(builder.warnings).toEqual([]);
      expect(group.options).toEqual({ caption: "don't" });
      expect(group.glyphs[0].options).toEqual({ 'data-t': "it's" });
    });
  });

  describe('when a quote mark stands where no value starts', () => {
    it('ends the entry at a ; written behind a quote mark inside the value', () => {
      const builder = new BlissSVGBuilder('[svg-title=say "a;b"]||B313');
      expect(builder.toJSON().options.svgTitle).toBe('say "a');
      expect(sources(builder)).toEqual(['UNSAFE_ATTRIBUTE_NAME b"']);
    });

    it('opens no second quote behind one that has closed', () => {
      const builder = new BlissSVGBuilder('[svg-title="x" "y;z"]||B313');
      expect(builder.toJSON().options.svgTitle).toBeUndefined();
      expect(sources(builder)).toEqual(['MALFORMED_QUOTED_VALUE svg-title="x" "y', 'UNSAFE_ATTRIBUTE_NAME z"']);
    });

    it('opens no quote behind a second = of the entry', () => {
      const builder = new BlissSVGBuilder('[svg-title=a="b;c"]||B313');
      expect(builder.toJSON().options.svgTitle).toBe('a="b');
      expect(sources(builder)).toEqual(['UNSAFE_ATTRIBUTE_NAME c"']);
    });

    it('ends the bracket at a ] written behind a quote mark inside the value', () => {
      const builder = new BlissSVGBuilder('[data-t=a"]B313/[data-u=b"]B291');
      expect(builder.warnings).toEqual([]);
      expect(builder.toJSON().groups[0].glyphs.map((glyph) => glyph.options)).toEqual([
        { 'data-t': 'a"' },
        { 'data-u': 'b"' },
      ]);
    });

    it('reads a bare key in quotes as two keys at its ;', () => {
      const builder = new BlissSVGBuilder('["a;b"]||B313');
      expect(sources(builder)).toEqual(['UNSAFE_ATTRIBUTE_NAME "a', 'UNSAFE_ATTRIBUTE_NAME b"']);
    });

    it('reports each of two keys that hold an apostrophe and draws both words', () => {
      const builder = new BlissSVGBuilder("[it's=1]|B313//[don't=2]|B291");
      expect(sources(builder)).toEqual(["UNSAFE_ATTRIBUTE_NAME it's", "UNSAFE_ATTRIBUTE_NAME don't"]);
      expect(builder.toString()).toBe('B313//B291');
    });
  });

  describe('when a value starts with a quote mark that does not end it', () => {
    it('refuses a caption that starts with an apostrophe and reads the word behind it', () => {
      // regression: the apostrophe that opens 'tis paired with the one in
      // don't, the input was read as one word and B313 was lost with no warning
      const options = new BlissSVGBuilder("[caption='tis]|B313//[caption=don't]|B291");
      const blocks = new BlissSVGBuilder("B313//B291{don't}");
      expect(sources(options)).toEqual(["MALFORMED_QUOTED_VALUE caption='tis"]);
      expect(options.toString()).toBe("B313//B291{don't}");
      expect(options.toJSON()).toEqual(blocks.toJSON());
      expect(options.svgCode).toBe(blocks.svgCode);
    });

    it('reads one value on each of two characters', () => {
      const builder = new BlissSVGBuilder(`[data-t="big]B313/[data-u=6' 2" wide]B291`);
      expect(sources(builder)).toEqual(['MALFORMED_QUOTED_VALUE data-t="big']);
      expect(builder.toJSON().groups[0].glyphs.map((glyph) => glyph.options)).toEqual([
        undefined,
        { 'data-u': `6' 2" wide` },
      ]);
    });

    it('ends the entry at a ; inside a pair that does not end the value', () => {
      const builder = new BlissSVGBuilder('[svg-title="a;b"c]||B313');
      expect(builder.toJSON().options.svgTitle).toBeUndefined();
      expect(sources(builder)).toEqual(['MALFORMED_QUOTED_VALUE svg-title="a', 'UNSAFE_ATTRIBUTE_NAME b"c']);
    });

    it('ends the bracket at a ] inside a pair that does not end the value', () => {
      const builder = new BlissSVGBuilder(`[data-t='a]B313/[data-u=b'c]B291`);
      expect(sources(builder)).toEqual(["MALFORMED_QUOTED_VALUE data-t='a"]);
      expect(builder.toJSON().groups[0].glyphs.map((glyph) => glyph.options)).toEqual([
        undefined,
        { 'data-u': "b'c" },
      ]);
    });

    it('splits an indicator list given to a word as the string is split', () => {
      const api = new BlissSVGBuilder('B313');
      api.group(0).applyIndicators("[data-t='tis]>B81;[data-t=don't]>B86");
      const dsl = new BlissSVGBuilder("B313;;[data-t='tis]>B81;[data-t=don't]>B86");
      expect(api.toJSON().groups[0].wordIndicators.codes)
        .toEqual(["[data-t='tis]>B81", "[data-t=don't]>B86"]);
      expect(api.toJSON()).toEqual(dsl.toJSON());
    });
  });

  describe('when two brackets with an apostrophe each stand at one scope', () => {
    it('reports the second bracket and applies the first', () => {
      const builder = new BlissSVGBuilder("[svg-title=it's][svg-desc=don't]||B313");
      expect(sources(builder)).toEqual(["MULTIPLE_OPTION_BRACKETS [svg-title=it's][svg-desc=don't]"]);
      expect(builder.toJSON().options).toEqual({ svgTitle: "it's" });
    });
  });

  describe('when an indicator list with an apostrophe in each bracket is applied', () => {
    it('splits the list given to a word as the string after ;; is split', () => {
      const api = new BlissSVGBuilder('B313');
      api.group(0).applyIndicators("[data-t=it's]>B81;[data-t=don't]>B86");
      const dsl = new BlissSVGBuilder("B313;;[data-t=it's]>B81;[data-t=don't]>B86");
      expect(api.warnings).toEqual([]);
      expect(api.toJSON().groups[0].wordIndicators.codes)
        .toEqual(["[data-t=it's]>B81", "[data-t=don't]>B86"]);
      expect(api.toJSON()).toEqual(dsl.toJSON());
      expect(api.svgCode).toBe(dsl.svgCode);
    });

    it('splits the list given to a character into its two indicators', () => {
      const api = new BlissSVGBuilder('B313');
      api.glyph(0).applyIndicators("[data-t=it's]>B81;[data-t=don't]>B86");
      expect(api.warnings).toEqual([]);
      expect(partsOf(api).map((part) => [part.codeName, part.options])).toEqual([
        ['B313', undefined],
        ['B81', { 'data-t': "it's" }],
        ['B86', { 'data-t': "don't" }],
      ]);
    });

    // note: the list is parted by the brackets the string parser finds, so
    // a quote mark that never closes and a `[` that opens no bracket hold no
    // `;` back; each of these was read as one code, or lost what stood behind
    // it, when the list had a reader of its own. A `[` inside a bracket opens
    // a pair: with its `]` the bracket reads whole, without it the first `[`
    // is never closed and its code is no code
    it.each([
      ['[data-t="a]>B81;B86', ['[data-t="a]>B81', 'B86'], ['MALFORMED_QUOTED_VALUE data-t="a']],
      ['[a=[x]>B81;B86', ['B86'], ['UNKNOWN_CODE [a=[x]>B81']],
      ['[a=[x]]>B81;B86', ['[a=[x]]>B81', 'B86'], []],
      ['B81;[a;B86', ['B81', 'B86'], ['UNKNOWN_CODE [a']],
    ])('parts %j where the string behind ;; parts it', (codes, kept, reported) => {
      const api = new BlissSVGBuilder('B313');
      api.group(0).applyIndicators(codes);
      const dsl = new BlissSVGBuilder(`B313;;${codes}`);
      expect(api.toJSON().groups[0].wordIndicators.codes).toEqual(kept);
      expect(sources(api)).toEqual(reported);
      expect(api.toJSON()).toEqual(dsl.toJSON());
      expect(sources(api)).toEqual(sources(dsl));
    });

    it('keeps the ; of a bracket written on a later code of the list', () => {
      // pins that every `;` is looked for outside the brackets, not only the
      // first; killed a hand mutant that read the later ones from the code
      const api = new BlissSVGBuilder('B313');
      api.group(0).applyIndicators('B81;[data-t="a;b";color=red]>B86');
      expect(api.warnings).toEqual([]);
      expect(api.toJSON().groups[0].wordIndicators.codes)
        .toEqual(['B81', '[data-t="a;b";color=red]>B86']);
    });

    it('sees the / written behind a bracket whose value holds an apostrophe', () => {
      // note: a `/` outside every bracket makes the code a word, which no
      // indicator slot holds; the apostrophe used to hide it as a quote
      // that never closed
      const api = new BlissSVGBuilder('B313');
      api.group(0).applyIndicators("[data-t=it's]>B81/B86");
      expect(api.toJSON().groups[0].wordIndicators).toBeUndefined();
      expect(api.warnings).toHaveLength(1);
      expect(api.warnings[0].source).toBe("[data-t=it's]>B81/B86");
    });
  });

  describe('when a quote mark is the first character of a value', () => {
    it.each([
      ['[svg-title="a;b\\u005Dc"]||B313', 'a;b]c'],
      ["[svg-title='a;b\\u005Dc']||B313", 'a;b]c'],
      ['[svg-title= "a;b" ]||B313', 'a;b'],
      ['[color=red;svg-title="a;b\\u005Dc"]||B313', 'a;b]c'],
      [`[svg-title="it's; fine"]||B313`, "it's; fine"],
    ])('reads %s as one value', (input, value) => {
      const builder = new BlissSVGBuilder(input);
      expect(builder.warnings).toEqual([]);
      expect(builder.toJSON().options.svgTitle).toBe(value);
    });

    it('reads a quoted value with an entry behind it', () => {
      const builder = new BlissSVGBuilder('[svg-title="a;b" ;color=red]||B313');
      expect(builder.warnings).toEqual([]);
      expect(builder.toJSON().options).toEqual({ svgTitle: 'a;b', color: 'red' });
    });

    it('ends the bracket at its own ] behind a quote mark that never closes', () => {
      const builder = new BlissSVGBuilder("[data-t='tis]B313/[data-u=a]B291");
      expect(sources(builder)).toEqual(["MALFORMED_QUOTED_VALUE data-t='tis"]);
      expect(builder.toJSON().groups[0].glyphs.map((glyph) => glyph.options)).toEqual([
        undefined,
        { 'data-u': 'a' },
      ]);
    });
  });
});
