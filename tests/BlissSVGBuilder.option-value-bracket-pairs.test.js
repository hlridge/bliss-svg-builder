import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { BlissSVGBuilder } from '../src/index.js';
import { WARNING_CODES } from '../src/lib/bliss-constants.js';

/**
 * Pins where an option bracket ends and what a bracket inside a value is:
 * brackets come in pairs, and nothing but brackets decides where the option
 * bracket ends.
 *
 * Covers:
 * - A `[` and the `]` that closes it belong to the value, with everything
 *   between them (a `;` included), at any depth and at every scope a bracket
 *   is read at.
 * - The option bracket ends at the first `]` that has no `[` of its own:
 *   quote marks play no part, so a value that starts with a quote mark is
 *   judged inside its own bracket and a later bracket reads as it stands.
 * - A bracket on its own in a value ends the bracket early or leaves it open:
 *   the bracket is reported and its options are left out.
 * - Text between an option bracket and its `|` or `||` is reported
 *   (`MALFORMED_GROUP_OPTIONS` / `MALFORMED_GLOBAL_OPTIONS`), never dropped,
 *   and the report names the spelling for a bracket on its own.
 * - `AMBIGUOUS_OPTION_VALUE`: a value that reads as one value and holds what
 *   looks like the start of another bracket or of another option is kept and
 *   reported once.
 *
 * Does NOT cover:
 * - How a bracket on its own is written inside quote marks (`\u005B`,
 *   `\u005D`) and what a save writes, see
 *   `BlissSVGBuilder.option-value-bracket-spellings.test.js`.
 * - The refusal of a value that starts with an unwrapped quote mark, see
 *   `BlissSVGBuilder.option-value-quote-reports.test.js`.
 * - The same laws on generated values, see
 *   `BlissSVGBuilder.option-value-saves.property.test.js`.
 */
describe('BlissSVGBuilder option-value bracket pairs', () => {
  const reportsOf = (builder) => builder.warnings.map((warning) => `${warning.code} ${warning.source}`);
  const wordOptionsOf = (builder) => builder.toJSON().groups.filter((group) => !group.glyphs[0].parts.some((part) => part.codeName === 'TSP')).map((group) => group.options);
  const DEEP = 'a [b [c [d [e [f [g [h [i [j] i] h] g] f] e] d] c] b] a';

  beforeAll(() => {
    BlissSVGBuilder.define({ PAIR_OWN: { codeString: '[data-note=see [3]]B291' } });
  });
  afterAll(() => {
    BlissSVGBuilder.removeDefinition('PAIR_OWN');
  });

  describe('when a value holds brackets in pairs', () => {
    it.each([
      ['[caption=See footnote [3]]|B313', 'See footnote [3]'],
      ['[caption=He [the teacher] said no]|B313', 'He [the teacher] said no'],
      ['[caption=As shown [Smith 2020; Jones 2021]]|B313', 'As shown [Smith 2020; Jones 2021]'],
      ['[caption={"a":[1,2]}]|B313', '{"a":[1,2]}'],
      ['[caption=[3]]|B313', '[3]'],
      ['[caption=[[a][b]]]|B313', '[[a][b]]'],
      // pins counting: a pattern of fixed depth stops reading at some depth
      [`[caption=${DEEP}]|B313`, DEEP],
    ])('reads %s as the caption %s and reports nothing', (input, caption) => {
      const builder = new BlissSVGBuilder(input);
      expect(reportsOf(builder)).toEqual([]);
      expect(wordOptionsOf(builder)).toEqual([{ caption }]);
    });

    it('ends the option at a ; outside a pair and keeps the one inside it', () => {
      const builder = new BlissSVGBuilder('[caption=a [b;c] d;color=red]|B313');
      expect(reportsOf(builder)).toEqual([]);
      expect(wordOptionsOf(builder)).toEqual([{ caption: 'a [b;c] d', color: 'red' }]);
    });

    it('keeps a pair in a quoted value, and a = inside a pair out of the split', () => {
      const builder = new BlissSVGBuilder('[svg-title="see [a=b; c]";color=red]||B313');
      expect(reportsOf(builder)).toEqual([]);
      expect(builder.toJSON().options).toEqual({ svgTitle: 'see [a=b; c]', color: 'red' });
    });

    it('reads a pair in the bracket of the whole line, of a character and of a part', () => {
      expect(new BlissSVGBuilder('[svg-title=see [3]]||B313').toJSON().options).toEqual({ svgTitle: 'see [3]' });
      const character = new BlissSVGBuilder('[data-note=see [3]]B313');
      expect(reportsOf(character)).toEqual([]);
      expect(character.toJSON().groups[0].glyphs[0].options).toEqual({ 'data-note': 'see [3]' });
      const part = new BlissSVGBuilder('B313;[data-note=see [3]]>B81');
      expect(reportsOf(part)).toEqual([]);
      expect(part.toJSON().groups[0].glyphs[0].parts[1].options).toEqual({ 'data-note': 'see [3]' });
    });

    it('reads a pair in a definition own bracket and in the list behind ;;', () => {
      const defined = new BlissSVGBuilder('PAIR_OWN/B313');
      expect(reportsOf(defined)).toEqual([]);
      expect(defined.toJSON().groups[0].glyphs[0].parts[0].options).toEqual({ 'data-note': 'see [3]' });
      const list = new BlissSVGBuilder('B313;;[data-note=see [3]]>B81');
      expect(reportsOf(list)).toEqual([]);
      expect(list.toString()).toBe('B313;;[data-note=see [3]]>B81');
      expect(list.svgCode).toContain('data-note="see [3]"');
    });

    it('reads a character bracket with a pair in a later part slot as the misplaced bracket it is', () => {
      const builder = new BlissSVGBuilder('B313;[data-note=see [3]]B81');
      expect(builder.warnings.map((warning) => warning.code)).toEqual(['MISPLACED_CHARACTER_OPTION']);
      expect(builder.warnings[0].message).toContain('[data-note=see [3]]>B81');
    });
  });

  describe('when a quote mark stands in a value that a bracket ends', () => {
    it.each([
      ['[caption="See footnote [3]]|B313//[caption=Se footnote [4]"]|B313', 'caption="See footnote [3]', 'Se footnote [4]"'],
      ["[caption='tis]|B313//[caption=the dogs']|B291", "caption='tis", "the dogs'"],
      ['[caption="Hello]|B313//[caption=world"]|B291', 'caption="Hello', 'world"'],
    ])('reads %s as two words, refuses the first caption and keeps the second', (input, refused, second) => {
      const builder = new BlissSVGBuilder(input);
      expect(reportsOf(builder)).toEqual([`MALFORMED_QUOTED_VALUE ${refused}`]);
      expect(wordOptionsOf(builder)).toEqual([undefined, { caption: second }]);
    });

    it('reads a later bracket whose bare key ends in the mark as its own word', () => {
      const builder = new BlissSVGBuilder("[caption='tis]|B313//[grid']|B291");
      expect(builder.warnings.map((warning) => warning.code)).toEqual(['MALFORMED_QUOTED_VALUE', 'UNSAFE_ATTRIBUTE_NAME']);
      expect(builder.toJSON().groups).toHaveLength(3);
    });

    it('reads a character bracket and the one behind it as two characters', () => {
      const builder = new BlissSVGBuilder("[data-t='tis]B313/[data-t=the dogs']B291");
      expect(reportsOf(builder)).toEqual(["MALFORMED_QUOTED_VALUE data-t='tis"]);
      const [first, second] = builder.toJSON().groups[0].glyphs;
      expect(first.options).toBeUndefined();
      expect(second.options).toEqual({ 'data-t': "the dogs'" });
    });

    it.each([
      ["[caption='tis]|B313", ['//B291', "//[caption=the dogs']|B291", "//[grid']|B291", "//B291{the dogs'; and cats :]}", "//B291']", '//B291;B81']],
      ['[caption=See footnote [3]]|B313', ['//B291', '//[caption=see [4]"]|B291', '//[caption=:]]|B291', '//B291]', '//B291[']],
      ["[caption=it's]|B313", ['//B291', "//[caption=the dogs']|B291", "//B291'"]],
    ])('reads the word %s the same whatever is written behind it', (first, tails) => {
      const alone = new BlissSVGBuilder(first);
      for (const tail of tails) {
        const followed = new BlissSVGBuilder(first + tail);
        expect(followed.toJSON().groups[0], tail).toEqual(alone.toJSON().groups[0]);
        expect(reportsOf(followed).slice(0, alone.warnings.length), tail).toEqual(reportsOf(alone));
      }
    });
  });

  describe('when a bracket stands on its own in a value', () => {
    it.each([
      ['[caption=Well done :]]|B313', '[caption=Well done :]]'],
      ['[caption=Sad :[]|B313', '[caption=Sad:[]'],
      ['[svg-title="a]b"]|B313', '[svg-title="a]b"]'],
    ])('reports %s, leaves its options out and draws the word', (input, source) => {
      const builder = new BlissSVGBuilder(input);
      expect(reportsOf(builder)).toEqual([`MALFORMED_GROUP_OPTIONS ${source}`]);
      expect(builder.toJSON()).toEqual(new BlissSVGBuilder('B313').toJSON());
      expect(builder.toString()).toBe('B313');
    });

    it('reports the bracket of the whole line the same way', () => {
      const builder = new BlissSVGBuilder('[svg-title="a]b";color=red]||B313');
      expect(reportsOf(builder)).toEqual(['MALFORMED_GLOBAL_OPTIONS [svg-title="a]b";color=red]']);
      expect(builder.toJSON().options).toEqual({});
    });

    it.each([
      ['[data-note=Well done :]]B313', ['UNKNOWN_CODE ]B313']],
      ['[data-note=Sad :[]B313', ['UNKNOWN_CODE [data-note=Sad:[]B313']],
      ['B313;[data-note=:]]>B81', ['MISPLACED_CHARACTER_OPTION [data-note=:]]>B81', 'UNKNOWN_CODE ]>B81']],
      // regression: a `[` on its own before a pair in a part bracket read in
      // silence, the pair taken for the bracket (`fill=red` applied and saved,
      // an empty pair dropping the option)
      ['B313;[data-note=Sad :[]>B81', ['UNKNOWN_CODE [data-note=Sad:[]>B81']],
      ['B313;[data-note=[fill=red]>B81', ['UNKNOWN_CODE [data-note=[fill=red]>B81']],
      ['[data-note=[fill=red]>B81', ['UNKNOWN_CODE [data-note=[fill=red]>B81']],
      ['B313;[data-note=see [3]>B81', ['UNKNOWN_CODE [data-note=see[3]>B81']],
    ])('reports %s, on a character or a part, as text that is no code and does not draw the character', (input, reported) => {
      // note: no bar follows the bracket here, so what is left behind it is
      // read as the code, and a character with a part that is no code fails
      const builder = new BlissSVGBuilder(input);
      expect(reportsOf(builder)).toEqual(reported);
      expect(builder.toString()).toBe('');
      expect(builder.svgCode).not.toContain('<path');
    });

    it('reports such a part bracket the same way where its code string is given to the API', () => {
      const builder = new BlissSVGBuilder('B313');
      builder.glyph(0).addPart('[data-note=[fill=red]>B81');
      expect(reportsOf(builder)).toEqual(['UNKNOWN_CODE [data-note=[fill=red]>B81']);
      expect(builder.toString()).toBe('');
    });

    it('reports a forgotten ] on its own word and reads the next word as written', () => {
      const builder = new BlissSVGBuilder('[caption=See footnote [3]|B313//[color=red]|B291');
      expect(builder.warnings.map((warning) => warning.code)).toEqual(['MALFORMED_GROUP_OPTIONS']);
      expect(wordOptionsOf(builder)).toEqual([undefined, { color: 'red' }]);
    });

    it('names the spelling for a bracket on its own in the report', () => {
      const [warning] = new BlissSVGBuilder('[caption=Well done :]]|B313').warnings;
      expect(warning.message).toBe('Invalid group options syntax: "[caption=Well done :]]|" - expected [options]| format. Ignoring. A "[" or "]" on its own in a value is written \\u005B or \\u005D inside quote marks, as in [caption="Well done :\\u005D"].');
      const [global] = new BlissSVGBuilder('[svg-title=:]]||B313').warnings;
      expect(global.message).toBe('Invalid global options syntax: "[svg-title=:]]||" - expected [options]|| format. Ignoring. A "[" or "]" on its own in a value is written \\u005B or \\u005D inside quote marks, as in [caption="Well done :\\u005D"].');
    });
  });

  describe('when text stands between an option bracket and its bar', () => {
    it.each([
      ['[color=red]abc]|B313', 'MALFORMED_GROUP_OPTIONS [color=red]abc]'],
      ['[color=red]abc]||B313', 'MALFORMED_GLOBAL_OPTIONS [color=red]abc]'],
      ['[color=red]abc|B313', 'MALFORMED_GROUP_OPTIONS [color=red]abc'],
      ['[color=red]abc||B313', 'MALFORMED_GLOBAL_OPTIONS [color=red]abc'],
      ['abc[color=red]|B313', 'MALFORMED_GROUP_OPTIONS abc[color=red]'],
      ['[color=red]a[grid]|B313', 'MALFORMED_GROUP_OPTIONS [color=red]a[grid]'],
    ])('reports %s, ignores the options and draws the word', (input, report) => {
      const builder = new BlissSVGBuilder(input);
      expect(reportsOf(builder)).toEqual([report]);
      expect(builder.toJSON()).toEqual(new BlissSVGBuilder('B313').toJSON());
    });

    it('adds no spelling to the report where every bracket has its partner', () => {
      const [warning] = new BlissSVGBuilder('[color=red]abc|B313').warnings;
      expect(warning.message).toBe('Invalid group options syntax: "[color=red]abc|" - expected [options]| format. Ignoring.');
    });

    it('still reads two whole brackets before a bar as a doubled bracket', () => {
      const builder = new BlissSVGBuilder('[color=red][grid]|B313');
      expect(builder.warnings.map((warning) => warning.code)).toEqual(['MULTIPLE_OPTION_BRACKETS']);
      expect(wordOptionsOf(builder)).toEqual([{ color: 'red' }]);
    });
  });

  describe('when a value reads as one value and looks like two', () => {
    it('reports two brackets on their own that close each other, with the spelling of the first value', () => {
      const builder = new BlissSVGBuilder('[caption=:[]|B313//[caption=:]]|B291');
      expect(reportsOf(builder)).toEqual(['AMBIGUOUS_OPTION_VALUE caption=:[]|B313//[caption=:]']);
      expect(wordOptionsOf(builder)).toEqual([{ caption: ':[]|B313//[caption=:]' }]);
      expect(builder.warnings[0].message).toBe('The value of "caption" is read as one value that holds a "]" and behind it the start of another bracket ("[caption="). If two brackets were meant, write the first as [caption=":\\u005B"]: a bracket on its own in a value is written \\u005B or \\u005D inside quote marks.');
    });

    it('reports the same shape inside quote marks, keeping the mark in the first value', () => {
      const builder = new BlissSVGBuilder('[caption=":[]|B313//[caption=:]"]|B291');
      expect(reportsOf(builder)).toEqual(['AMBIGUOUS_OPTION_VALUE caption=":[]|B313//[caption=:]"']);
      expect(builder.warnings[0].message).toContain('write the first as [caption="\\":\\u005B"]:');
    });

    it('reports a quoted value that holds a ; and the start of another option', () => {
      const builder = new BlissSVGBuilder("[caption='tis;svg-title=the dogs']||B313");
      expect(reportsOf(builder)).toEqual(["AMBIGUOUS_OPTION_VALUE caption='tis;svg-title=the dogs'"]);
      expect(builder.toJSON().options).toEqual({ caption: 'tis;svg-title=the dogs' });
      expect(builder.warnings[0].message).toBe('The value of "caption" is read as one quoted value that holds a ";" and behind it the start of another option ("svg-title="). If two options were meant, write the first as caption="\'tis": a value that starts with a quote mark is wrapped in quote marks.');
    });

    it('finds the start of another option behind a later ; too, and names it as written', () => {
      // pins the entries between the first ; and the option start: one with
      // no = is stepped over, and a pair in the name is quoted, not blanked
      const later = new BlissSVGBuilder('[svg-title="a;b;c=d"]||B313');
      expect(reportsOf(later)).toEqual(['AMBIGUOUS_OPTION_VALUE svg-title="a;b;c=d"']);
      expect(later.warnings[0].message).toContain('the start of another option ("c="). If two options were meant, write the first as svg-title="\\"a":');
      const paired = new BlissSVGBuilder('[svg-title="a;b[c]=d"]||B313');
      expect(paired.warnings[0].message).toContain('the start of another option ("b[c]=").');
    });

    it.each([
      '[svg-title="Hello; goodbye"]||B313',
      '[svg-title="a=1; b"]||B313',
      // pins that a pair in a quoted value is stepped over whole
      '[svg-title="As shown [Smith 2020; see=fig]"]||B313',
      '[caption=See [3] and [4]]|B313',
      '[caption=As shown [Smith 2020; see=fig]]|B313',
      '[caption=m[0][1]]|B313',
      '[caption=a [b] c=d]|B313',
    ])('reports nothing for %s', (input) => {
      expect(new BlissSVGBuilder(input).warnings).toEqual([]);
    });

    it('reports once where a value holds both shapes', () => {
      const builder = new BlissSVGBuilder('[svg-title="a;b=c [d] [e=f]"]||B313');
      expect(builder.warnings.map((warning) => warning.code)).toEqual(['AMBIGUOUS_OPTION_VALUE']);
      expect(builder.toJSON().options).toEqual({ svgTitle: 'a;b=c [d] [e=f]' });
    });

    it('lists the code among the warning codes', () => {
      expect(WARNING_CODES.AMBIGUOUS_OPTION_VALUE).toBe('AMBIGUOUS_OPTION_VALUE');
      expect(WARNING_CODES.AMBIGUOUS_QUOTED_VALUE).toBeUndefined();
    });
  });
});
