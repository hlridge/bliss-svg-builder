/**
 * Writes the numbers of the Captions page (docs/handbook/writing/captions.md)
 * between its two marker comments, <!-- caption-numbers:start --> and
 * <!-- caption-numbers:end -->.
 *
 * Every number in that block comes from the library in src/: the constants it
 * draws captions with, and pictures this script builds with it. No number is
 * typed here, so when a constant changes, a new run brings the page along.
 * What the block says in words (which value is the default, which values are
 * refused, which way an offset moves a caption, where `push` puts one) is
 * checked by a build first, and the script stops with an error where a build
 * disagrees.
 *
 * Run by hand from the repository root:
 *
 *   node docs/scripts/caption-numbers.mjs           writes the block
 *   node docs/scripts/caption-numbers.mjs --check   writes nothing; exits 1
 *                                                   if the page would change
 *
 * A second run with nothing changed in src/ leaves the page as it is. Another
 * page can get a block of its own: give it a pair of markers of its own and
 * add an entry to PAGES below.
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { BlissSVGBuilder } from '../../src/index.js';
import {
  CAPTION_DEFAULT_SIZE,
  CAPTION_DISTANCE,
  CAPTION_OPTION_KEYS,
  CAPTION_FLIP_OFFSET,
  CAPTION_PUSH_TARGET,
  CAPTION_ROW_ABOVE,
  CAPTION_ROW_BELOW,
  KEYWORD_OPTION_VALUES,
  WARNING_CODES,
} from '../../src/lib/bliss-constants.js';

// Numbers as the builder writes them: at most four decimals, no trailing zeros.
const written = (number) => String(parseFloat(Number(number).toFixed(4)));

const build = (input) => new BlissSVGBuilder(input);

const viewBoxOf = (builder) => builder.svgCode.match(/viewBox="([^"]*)"/)[1].split(' ').map(Number);
const heightOf = (builder) => viewBoxOf(builder)[3];

const sameDrawing = (a, b) => build(a).svgCode === build(b).svgCode;

const warningCodes = (input) => build(input).warnings.map((warning) => warning.code);

const check = (holds, claim) => {
  if (!holds) throw new Error(`caption-numbers: a build disagrees with the page: ${claim}`);
};

// The same picture with every caption taken away, from the picture and from
// each word, so the block can say how much its captions grew it.
const withoutCaptions = (input) => {
  const builder = build(input);
  builder.removeOptions('caption');
  for (let index = 0; builder.group(index); index += 1) builder.group(index).removeOptions('caption');
  return builder;
};

const camelCase = (key) => key.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());

// --- The defaults, each found by a build ---

const PLAIN = 'B313{hi}';

// The value a keyword option takes where none is written: the one of its
// words that draws the picture the unwritten option draws. `others` are
// picture options the comparison needs for the option to act at all.
const keywordDefault = (key, others, content) => {
  const plain = others ? `[${others}]||${content}` : content;
  const withWord = (word) => `[${others ? `${others};` : ''}${key}=${word}]||${content}`;
  const found = KEYWORD_OPTION_VALUES.get(key).filter((word) => sameDrawing(withWord(word), plain));
  check(found.length === 1, `${key} has exactly one default among ${KEYWORD_OPTION_VALUES.get(key).join(', ')}`);
  return found[0];
};

// An offset of 0 or more moves the row outward by exactly its value, so two
// builds with an offset give the line the default lies on.
const offsetDefault = () => {
  const plain = heightOf(build(PLAIN));
  const one = heightOf(build(`[caption-offset=1]||${PLAIN}`));
  const two = heightOf(build(`[caption-offset=2]||${PLAIN}`));
  const found = parseFloat((1 - (one - plain) / (two - one)).toFixed(4));
  check(sameDrawing(`[caption-offset=${found}]||${PLAIN}`, PLAIN), `caption-offset defaults to ${found}`);
  return found;
};

// The smallest count `caption-span` takes without a report, and the count
// that draws what an unwritten one draws.
const spanFacts = () => {
  const words = 'B313{hi}//B291//B392';
  let smallest = 0;
  while (warningCodes(`[caption-span=${smallest}]|${words}`).length > 0) smallest += 1;
  let fallback = smallest;
  while (!sameDrawing(`[caption-span=${fallback}]|${words}`, words)) fallback += 1;
  check(warningCodes(`[caption-span=${smallest + 0.5}]|${words}`).includes(WARNING_CODES.OUT_OF_RANGE_OPTION_VALUE),
    'caption-span takes whole numbers only');
  return { smallest, fallback };
};

// The size under which a caption size is refused, read from the library's
// own refusal of a negative size, and checked on both sides.
const sizeFloor = () => {
  const [refusal] = build(`[caption-size=${-CAPTION_DEFAULT_SIZE}]||${PLAIN}`).warnings;
  const floor = Number(refusal?.message.match(/a number above (-?[\d.]+)/)?.[1]);
  check(Number.isFinite(floor), 'a refused caption-size names the size it must be above');
  check(warningCodes(`[caption-size=${floor}]||${PLAIN}`).includes(WARNING_CODES.OUT_OF_RANGE_OPTION_VALUE),
    `caption-size ${floor} is refused`);
  check(warningCodes(`[caption-size=${floor + CAPTION_DEFAULT_SIZE / 100}]||${PLAIN}`).length === 0,
    `a caption-size just above ${floor} is drawn`);
  check(sameDrawing(`[caption-size=${CAPTION_DEFAULT_SIZE}]||${PLAIN}`, PLAIN),
    'the default caption size is the one the code names');
  return floor;
};

// A negative offset brings a row toward the symbols, a positive one away.
const checkOffsetDirection = () => {
  const plain = heightOf(build(PLAIN));
  check(heightOf(build(`[caption-offset=-1;caption-fallback=stay]||${PLAIN}`)) < plain, 'a negative offset is toward the symbols');
  check(heightOf(build(`[caption-offset=1]||${PLAIN}`)) > plain, 'a positive offset is away from the symbols');
};

// With no caption-color written, a caption takes its word's colour.
const checkColourDefault = () => {
  const svg = build('[color=blue]||B313{hi}//[color=red]|B291{yo}').svgCode;
  check(/<g fill="blue">/.test(svg) && /<g fill="red">/.test(svg), "a caption takes its word's colour by default");
  check(!/bliss-captions/.test(build('B313').svgCode), 'a word with no caption has none');
};

// Where `push` puts a caption that has a symbol in its way, in words, for each
// target the code can name. The words are written only after builds agree
// with them, and a target with no entry here stops the script, so the page
// never keeps the words of another target.
const PUSH_TARGETS = {
  'band-edge': {
    words: 'With `push`, a caption that has a symbol in its way is placed as an offset of 0 places it: at the edge of the band. '
      + "Where a symbol reaches past that edge, the caption is placed as if the band ended at the symbol's furthest line.",
    // B604 reaches 18: two zones' worth of offsets that put it in the way, and
    // a crop it reaches 2 past.
    holds: () => sameDrawing('[caption-offset=-4]||B604{hi}', 'B604{hi}')
      && sameDrawing('[caption-offset=-3]||B604{hi}', 'B604{hi}')
      && heightOf(build('[crop-bottom=4]||B604{hi}')) === heightOf(build('[crop-bottom=4;caption-offset=2]||B604{hi}')),
  },
};

const pushTargetWords = () => {
  const target = PUSH_TARGETS[CAPTION_PUSH_TARGET];
  if (!target) throw new Error(`caption-numbers: no words for the push target "${CAPTION_PUSH_TARGET}"; write them in PUSH_TARGETS`);
  check(target.holds(), `push places a caption as the words for "${CAPTION_PUSH_TARGET}" say`);
  return target.words;
};

// What the offset means for a caption that a flip value has moved to the
// other side, in words, for each meaning the code can name. As with the push
// target, the words are written only after builds agree with them.
const FLIP_OFFSETS = {
  'toward-symbols': {
    words: 'With `flip-push` or `flip-stay`, a caption that has a symbol in its way is first tried on the other side, '
      + 'with the offset counted there as it is on the side that was asked for: a negative number is toward the symbols on either side. '
      + 'Where that side has room, the caption stands there. Where it has none, `flip-push` places the caption as `push` does, on that side, '
      + 'and `flip-stay` leaves it where the offset puts it there.',
    // B604 leaves the top zone empty. B367;B81 under a compact crop has its
    // base in the way at the bottom and its indicator in the way at the top.
    holds: () => {
      const blocked = '[crop=compact;caption-offset=-4';
      return sameDrawing('[caption-offset=-4;caption-fallback=flip-stay]||B604{hi}', '[caption-position=top;caption-offset=-4]||B604{hi}')
        && sameDrawing('[caption-offset=-4;caption-fallback=flip-push]||B604{hi}', '[caption-position=top;caption-offset=-4]||B604{hi}')
        && sameDrawing(`${blocked};caption-fallback=flip-push]||B367;B81{hi}`, `${blocked};caption-position=top]||B367;B81{hi}`)
        && sameDrawing(`${blocked};caption-fallback=flip-stay]||B367;B81{hi}`, `${blocked};caption-position=top;caption-fallback=stay]||B367;B81{hi}`);
    },
  },
};

const flipOffsetWords = () => {
  const meaning = FLIP_OFFSETS[CAPTION_FLIP_OFFSET];
  if (!meaning) throw new Error(`caption-numbers: no words for the flip offset "${CAPTION_FLIP_OFFSET}"; write them in FLIP_OFFSETS`);
  check(meaning.holds(), `a flip places a caption as the words for "${CAPTION_FLIP_OFFSET}" say`);
  return meaning.words;
};

// --- The block ---

// A Markdown table. A `|` inside a cell (the `||` of a picture option) is
// escaped, or it would end the cell.
const table = (header, rows) => {
  const line = (cells) => `| ${cells.map((cell) => cell.replace(/\|/g, '\\|')).join(' | ')} |`;
  return [line(header), `|${header.map(() => '---').join('|')}|`, ...rows.map(line)].join('\n');
};

const MEASURED = [
  ['B313', 'a word alone'],
  ['B313{hi}', 'a caption under its word'],
  ['[caption-position=top]||B313{hi}', 'a caption over its word'],
  ['[caption-size=5]||B313{hi}', 'a caption at another size'],
  ['[caption-offset=2]||B313{hi}', 'a caption moved away from the symbols'],
  ['[caption=hello]||B313{hi}', 'a word caption and a whole-line caption'],
  ['[caption-offset=-4]||B313{hi}', 'a caption one zone in, where the symbol leaves room'],
  ['[caption-offset=-4]||B604{hi}', 'a caption one zone in, where the symbol is in the way (`push`)'],
  ['[caption-offset=-4;caption-fallback=stay]||B604{hi}', 'the same with `stay`'],
  ['[crop-bottom=4]||B604{hi}', 'a crop that the symbol reaches past (`push`)'],
  ['[crop-bottom=4;caption-fallback=stay]||B604{hi}', 'the same with `stay`'],
  ['[caption-offset=-4;caption-fallback=flip-stay]||B604{hi}', 'a caption one zone in that goes to the other side, where the symbol leaves room'],
  ['[crop=compact;caption-offset=-4;caption-fallback=flip-push]||B367;B81{hi}', 'a symbol in the way on both sides (`flip-push`)'],
  ['[crop=compact;caption-offset=-4;caption-fallback=flip-stay]||B367;B81{hi}', 'the same with `flip-stay`'],
];

const captionNumbers = () => {
  checkOffsetDirection();
  checkColourDefault();
  const position = keywordDefault('caption-position', '', PLAIN);
  // B604 reaches below the earthline, into a caption one zone in, so there
  // the two fallbacks draw different pictures.
  const fallback = keywordDefault('caption-fallback', 'caption-offset=-4', 'B604{hi}');
  const offset = offsetDefault();
  const span = spanFacts();
  const floor = sizeFloor();

  const row = CAPTION_ROW_ABOVE + CAPTION_ROW_BELOW;
  const constants = table(['', 'Grid units'], [
    ['The default caption size', written(CAPTION_DEFAULT_SIZE)],
    ["The distance between the symbols and a caption's row, and between two rows", written(CAPTION_DISTANCE)],
    ['The height of a row, as a share of its size',
      `${written(row)} (${written(CAPTION_ROW_ABOVE)} above the baseline, ${written(CAPTION_ROW_BELOW)} below)`],
    ['The height of a row at the default size', written(row * CAPTION_DEFAULT_SIZE)],
  ]);

  const words = (key) => KEYWORD_OPTION_VALUES.get(key).map((word) => `\`${word}\``).join(', ');
  const described = {
    'caption': ['a text', 'none'],
    'caption-span': [`a whole number, ${span.smallest} or more`, written(span.fallback)],
    'caption-position': [words('caption-position'), `\`${position}\``],
    'caption-offset': ['a number of grid units, negative toward the symbols', written(offset)],
    'caption-fallback': [words('caption-fallback'), `\`${fallback}\``],
    'caption-size': [`a number of grid units, above ${floor}`, written(CAPTION_DEFAULT_SIZE)],
    'caption-color': ['a colour', "the colour of the caption's word"],
  };
  check(CAPTION_OPTION_KEYS.every((key) => key in described), 'every caption option has a row');
  const options = table(['Option', 'From a program', 'Values', 'Default'],
    CAPTION_OPTION_KEYS.map((key) => [`\`${key}\``, `\`${camelCase(key)}\``, ...described[key]]));

  const heights = table(['Input', 'What it shows', 'Picture height', 'Grown by its captions'],
    MEASURED.map(([input, what]) => {
      const builder = build(input);
      check(builder.warnings.length === 0, `${input} builds with no warning`);
      const height = heightOf(builder);
      return [`\`${input}\``, what, written(height), written(height - heightOf(withoutCaptions(input)))];
    }));

  return [
    '<!-- Written by docs/scripts/caption-numbers.mjs from the code in src/. Run it again rather than editing these lines. -->',
    '',
    constants,
    '',
    options,
    '',
    pushTargetWords(),
    '',
    flipOffsetWords(),
    '',
    'The heights are those of the picture as built with no other option: the viewBox, margins included.',
    '',
    heights,
  ].join('\n');
};

// --- Writing ---

const PAGES = [
  {
    file: fileURLToPath(new URL('../handbook/writing/captions.md', import.meta.url)),
    marker: 'caption-numbers',
    render: captionNumbers,
  },
];

const withBlock = (page, text) => {
  const start = `<!-- ${page.marker}:start -->`;
  const end = `<!-- ${page.marker}:end -->`;
  const from = text.indexOf(start);
  const to = text.indexOf(end);
  if (from < 0 || to < from) throw new Error(`caption-numbers: ${page.file} has no ${start} ... ${end} pair`);
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const block = page.render().replace(/\n/g, eol);
  return `${text.slice(0, from + start.length)}${eol}${block}${eol}${text.slice(to)}`;
};

const checkOnly = process.argv.includes('--check');
let stale = 0;
for (const page of PAGES) {
  const before = readFileSync(page.file, 'utf8');
  const after = withBlock(page, before);
  if (after === before) continue;
  stale += 1;
  if (checkOnly) console.log(`caption-numbers: ${page.file} would change`);
  else {
    writeFileSync(page.file, after);
    console.log(`caption-numbers: wrote ${page.file}`);
  }
}
if (stale === 0) console.log('caption-numbers: every page is up to date');
if (checkOnly && stale > 0) process.exitCode = 1;
