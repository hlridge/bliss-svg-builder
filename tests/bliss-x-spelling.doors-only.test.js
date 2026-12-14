/**
 * Pins that X codes are known at three doors and nowhere else in the source:
 * every line under `src` that speaks of an X code is listed here, line for
 * line, so a new mention fails until somebody decides where it belongs.
 *
 * An X run (`XKarl`) is an older spelling of an inline text (`!Karl!`). One
 * module writes it as that text (`bliss-x-spelling.js`), called where a
 * written string is read (door 1, the parser), where a composition object is
 * read (door 2, the builder) and where a definition is stored (door 3, the
 * builder, with the refusal of a definition named as an X run). At door 1 the
 * parser also asks the module whether a name it is about to read as a code is
 * a run the module left unread (one written where no text can open), which is
 * no code. Past those calls nothing reads, names or explains an X code. Behavioural tests cannot
 * state that: they show that X strings still read, not that one reader does it.
 *
 * A line "speaks of X" when a capital X starts a word in it (`Xa`, `'X'`,
 * `X run`, `X_RUN_BODY`), when it names something the module exports or the
 * module's file, when it names a helper in the X style (`isXCode`), or when
 * it writes the letter by its number (`88`, `0x58`, `\x58`, `\u0058`), as a
 * reader written without the capital would. The few words that start with X
 * and are no code (`XML`) are named below; a capital X that means something
 * else (the x axis, the letter itself) is listed with the lines, under its
 * own heading, so it too was looked at.
 *
 * Covers:
 * - Every file under `src` but the types and the font's licence, whatever
 *   its extension: the lines that speak of X are exactly the listed ones, so
 *   both a new mention and a listed line that has gone fail.
 * - The two files that are about X as a whole: the module, and the letter
 *   outline data, whose table is keyed by `X` and the letter.
 * - The names of the helpers that read X codes before the doors existed:
 *   none is written anywhere under `src`, the two whole files included.
 * - That the scan can fail: lines it must flag and lines it must pass, files
 *   it must read and the two it leaves unread.
 *
 * Does NOT cover:
 * - What the module writes for an X run, see `bliss-x-spelling.test.js`.
 * - That each door reads X strings as before, see
 *   `BlissParser.x-codes.test.js`, `BlissSVGBuilder.x-run-characters.test.js`
 *   and `BlissSVGBuilder.x-stored-definitions.test.js`.
 * - What the removal of the X definitions left behind, see
 *   `BlissSVGBuilder.x-codes-removed.test.js`.
 * - `src/index.d.ts`: the types describe X codes to the people who write
 *   them, which is no handling of them.
 * - A helper whose name ends in a capital X with nothing after it
 *   (`bodyFromX`): the scan cannot tell it from `offsetX`.
 */
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import * as xSpelling from '../src/lib/bliss-x-spelling.js';

const SRC = resolve(import.meta.dirname, '..', 'src');

// Words that start with a capital X and are no X code.
const ORDINARY_WORDS = new Set(['XML', 'XMLNS', 'XSS']);
// A capital X that starts a word, with the rest of that word.
const X_WORD = /(?<![\p{L}\p{N}_$])X[\p{L}\p{N}_]*/gu;
// A helper named in the X style, where the X stands inside the name.
const X_HELPER = /[a-z]X(?:Codes?|Runs?|Names?|Letters?|Spelling|TXT)/;
// The letter written by its number: the character code as a number of its
// own (not a digit run inside a longer number or a name), or as an escape.
const X_BY_NUMBER = /(?<![\w.])(?:88|0x58)(?![\w.])|\\x58|\\u0058|\\u\{0*58\}/i;
// What the module exports, and the name it is imported by.
const MODULE_NAMES = [...Object.keys(xSpelling), 'bliss-x-spelling'];

const speaksOfX = (line) =>
  (line.match(X_WORD) ?? []).some((word) => !ORDINARY_WORDS.has(word))
  || X_HELPER.test(line)
  || X_BY_NUMBER.test(line)
  || MODULE_NAMES.some((name) => line.includes(name));

// The two files under `src` that are no source: the types, which describe X
// codes to the people who write them, and the font's licence.
const NOT_READ = ['index.d.ts', 'external-font-data/FONT_LICENSE'];
const isRead = (file) => !NOT_READ.includes(file);

// Every file under `src`, as a path from it with forward slashes.
const filesUnderSrc = () => readdirSync(SRC, { recursive: true })
  .filter((file) => statSync(resolve(SRC, file)).isFile())
  .map((file) => file.replaceAll('\\', '/'))
  .sort();

// The files the scan reads.
const sourceFiles = () => filesUnderSrc().filter(isRead);

// A file's lines, trimmed: the source mixes line endings and indentation.
const linesOf = (file) => readFileSync(resolve(SRC, file), 'utf8')
  .split(/\r?\n/)
  .map((line) => line.trim());

const linesThatSpeakOfX = (file) => linesOf(file).filter(speaksOfX).sort();

// The two files that are about X as a whole.
const WHOLE_FILES = [
  // The one reader of an X run.
  'lib/bliss-x-spelling.js',
  // The letter outlines: a table keyed by `X` and the letter.
  'external-font-data/liberation-sans-svg-path-data.js',
];

// The lines that speak of an X code, each where a door stands.
const AT_A_DOOR = {
  // Door 1: a written string.
  'lib/bliss-parser.js': [
    'import { textOfXCode, textSpellingOf } from "./bliss-x-spelling.js";',
    '* every X run is written as the inline text that means the same, so that what',
    'export const writtenAsRead = (inputString) => textSpellingOf(withoutReservedMarks(inputString.trim()));',
    // A run the call above left unread, where no text can open: no code.
    'const namesCode = matched !== null && textOfXCode(matched[1]) === null;',
  ],
  'lib/bliss-svg-builder.js': [
    'import { textOfXCode, textSpellingOf } from "./bliss-x-spelling.js";',
    // Door 2: a composition object.
    '// The codes a composition object was given, each X code read as the inline',
    '// A character an object names by an X code is named as an older save names',
    'if (textOfXCode(glyph[field]) !== null) delete glyph[field];',
    '// A character an object names by an X code and gives no parts is named by',
    '// and no save of it writes an X code.',
    'const text = textOfXCode(glyph[field]);',
    '// one: a part written as a save writes a text, and a part named by an X',
    '// code, which is the text of its letters. A refusal saved on an X code was',
    'const named = textOfXCode(part.codeName);',
    // Door 3: a stored definition, and the names an X run is written by.
    "// A definition's code string as it is judged and stored: every X run written",
    '// no reader of a stored code string meets an X run. Then read as an input',
    'return withoutInputWhitespace(textSpellingOf(written));',
    '// A name an X run is written by (X and letters, a hyphen allowed between',
    '// A name that leaves that grammar (XRAY1, XRAY-1) reaches its definition.',
    'if (textOfXCode(code) !== null) {',
    'throw new Error(`"${code}" collides with the external-character namespace (X followed by letters): the parser reads such tokens as external text, so this definition would be unreachable. Choose a name that is not X followed by letters.`);',
  ],
  // The one lookup into the outline table, by its key.
  'lib/bliss-text-run.js': [
    "const key = letter === NO_BREAK_SPACE ? 'X ' : `X${letter.normalize('NFC')}`;",
  ],
};

// Lines where a capital X starts a word and no X code is meant.
const NOT_AN_X_CODE = {
  'lib/bliss-constants.js': [
    // The x axis, as an option name.
    '* The name is resolved before the axis test so `X` and `x` behave alike, and',
    // A stand-in for any warning code.
    '* emitted on `builder.warnings` references `WARNING_CODES.X` rather than an inline',
  ],
  'lib/bliss-element.js': [
    // The x axis.
    '// X positioning: only override if no explicit x was provided',
    '// Note: Indicator positioning (X and Y) is now handled at level 2 by #positionIndicatorGroup',
  ],
  'lib/bliss-element-definitions.js': [
    // The letter X, written as a text.
    'B76: { codeString: "!V!" },  B77: { codeString: "!W!" },  B78: { codeString: "!X!" },',
  ],
  'lib/bliss-svg-builder.js': [
    // The x axis, as an option name.
    '// it is not always the typed one: `X` is stored as `x`.',
  ],
};

const listedLinesOf = (file) => [...(AT_A_DOOR[file] ?? []), ...(NOT_AN_X_CODE[file] ?? [])].sort();

// The helpers that read X codes before the doors existed, and the key they
// routed a run by.
const REMOVED_NAMES = [
  'processXCodes', 'classifyXCode', 'slotCodeOf', 'withXCodesAsWritten',
  'textFallbackDefinitionOf', 'collapseExternalLetterRuns', 'expandedRunWord',
  'createExternalGlyph', 'createTextFallbackGlyph', 'hasPathData', 'XTXT_',
];

describe('bliss-x-spelling doors only', () => {
  describe('when the source is read line by line', () => {
    it.each(sourceFiles().filter((file) => !WHOLE_FILES.includes(file)))(
      'finds in %s the listed lines and no other line that speaks of X',
      (file) => {
        expect(linesThatSpeakOfX(file)).toEqual(listedLinesOf(file));
      },
    );

    it('lists only files that are there', () => {
      const listed = [...WHOLE_FILES, ...Object.keys(AT_A_DOOR), ...Object.keys(NOT_AN_X_CODE)];

      expect(listed.filter((file) => !sourceFiles().includes(file))).toEqual([]);
      expect(NOT_READ.filter((file) => !filesUnderSrc().includes(file))).toEqual([]);
    });

    it('keeps both whole files about X', () => {
      const silent = WHOLE_FILES.filter((file) => linesThatSpeakOfX(file).length === 0);

      expect(silent).toEqual([]);
    });
  });

  describe('when a helper that read X codes before the doors is looked for', () => {
    it.each(REMOVED_NAMES)('finds %s in no source file', (name) => {
      const holders = sourceFiles().filter((file) => linesOf(file).some((line) => line.includes(name)));

      expect(holders).toEqual([]);
    });
  });

  describe('when the scan is asked about a line', () => {
    it.each([
      ["const shape = definitions['Xa'];"],
      ["if (code[0] === 'X') return read(code);"],
      ['const LETTER_RUN = /^X[a-z]+$/;'],
      ['// an X run is one text'],
      ['// XKarl is four letters, Xλ one'],
      ['static #X_NAMESPACE_PATTERN = pattern;'],
      ['if (isXCode(name)) return null;'],
      ['const runs = splitXRuns(codeString);'],
      ['return textSpellingOf(codeString);'],
      ['const text = textOfXCode(code);'],
      ['import { anything } from "./bliss-x-spelling.js";'],
      ['if (code.charCodeAt(0) === 88) return read(code);'],
      ['const isRun = code.codePointAt(0) === 0x58;'],
      ['const LETTER_RUN = /^\\x58[a-z]+$/;'],
      ["const mark = '\\u0058';"],
      ["const mark = '\\u{58}';"],
    ])('flags %s', (line) => {
      expect(speaksOfX(line)).toBe(true);
    });

    it.each([
      ['const width = maxX - minX;'],
      ['// the XML declaration, the XMLNS attribute, an XSS guard'],
      ['const offsetX = box.x + anchorOffsetX;'],
      ['const x = options.x ?? 0;'],
      ['const boxX = 2, lineX2 = 4;'],
      ['const ratio = 0.88, wide = 188, deep = 8.88;'],
    ])('passes %s', (line) => {
      expect(speaksOfX(line)).toBe(false);
    });
  });

  describe('when the scan is asked about a file', () => {
    it.each([
      ['index.js'],
      ['lib/reader.mjs'],
      ['lib/reader.ts'],
      ['lib/letters.json'],
    ])('reads %s', (file) => {
      expect(isRead(file)).toBe(true);
    });

    it.each([
      ['index.d.ts'],
      ['external-font-data/FONT_LICENSE'],
    ])('leaves %s unread', (file) => {
      expect(isRead(file)).toBe(false);
    });
  });
});
