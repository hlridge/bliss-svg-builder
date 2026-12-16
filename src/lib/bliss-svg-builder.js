/** 
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { blissElementDefinitions, builtInCodes, isSpaceGlyph, protectedCodes } from "./bliss-element-definitions.js";
import { BlissElement, letterRunsOf } from "./bliss-element.js";
import { BlissParser, withContentSetAside, COORD_SUFFIX_PATTERN, MAX_INPUT_LENGTH, giveLetterData, layoutDefinitionOf, extractPositionFromOptions, normalizePositionFields, pullsInWordSpace, refuseTextAsWord, resolveKerning, kerningOptionEntries, textIsWordInPart, withoutFirstLetterOptions, withoutInputWhitespace } from "./bliss-parser.js";
import { TEXT_STAND_IN, characterCountOfText, closesWithCaption, fitsShortForm, judgedCodeString, textsOf, withoutReservedMarks } from "./bliss-text-scanner.js";
import { TEXT_PART_CODE, behindLeadingBrackets, withoutEmptyRegion, writtenNumber, TEXT_EM_SIZE, LINE_BREAK_PATTERN, CAPTION_OPTION_KEYS, CAPTION_DEFAULT_SIZE, BOOLEAN_OPTION_KEYS, INTERNAL_OPTIONS, KERNING_OPTION_KEYS, PUBLICATION_MAP, KNOWN_OPTION_KEYS, GLOBAL_ONLY_OPTION_KEYS, TRANSIENT_REFUSED_OPTION_KEYS, transientRefusalMessage, isDocumentDefiningAttribute, isLibraryOwnedRootAttribute, isImageAttribute, ANCHOR_ATTRIBUTE_NAMES, BAND_HEIGHT, DEFAULT_STROKE_WIDTH, admitOptions, canonicalOptionKey, optionNameIsAlreadyRefused, layerKeyNameRefusal, reservedAttributeMessage, unsafeAttributeNameMessage, programmaticOptionKey, deleteOptionByName, removeElementOption, optionsWithFirstCaption, GEOMETRY_OPTION_KEYS, SIZE_OPTION_KEYS, COMPUTED_GEOMETRY_INPUTS, ELEMENT_CLASSES, BACKGROUND_AREA_ELEMENTS, CURATED_ATTRIBUTE_SOURCES, CONTAINER_SHADOWED_ATTRIBUTES, targetOfClass, judgeNumericOptionValue, judgeTextOptionValue, judgeKeywordOptionValue, bareElementKeyRefusal, KEYWORD_OPTION_VALUES, textOfValue, escapeHtml, isSafeAttributeName, camelToKebab, isNamedOptionKey, INTERNAL_ONLY_SPELLINGS, isLayerAttributeKey, isElementLayerKey, parseLayerAttributeKey, generateKey, LIB_VERSION, WARNING_CODES, serializeOptionValue, peelCharacterBrackets, WRITTEN_COORDINATE_PATTERN, writtenWidth } from "./bliss-constants.js";
import { ElementHandle, assertCodeArg, assertKeyArgs, assertOptsArg } from "./element-handle.js";
import { basePartCount, filterToIndicators, getBareCode, lookupEffectiveDefinition, mergeWordIndicatorsOntoHead, resolveEffectiveDefinition, resolveWordIndicatorOverlay, SINGLE_CODE_TOKEN, wordIndicatorNode } from "./indicator-utils.js";
import { resolveHeadIndex, headScanCode } from "./bliss-head-glyph-exclusions.js";
import { translateFilters, filterReach, numberFilters, fillFilterIds } from "./bliss-filters.js";
import { guardedTextDrawer, layoutTextRun, letterKerningRulesOf, lettersOf, textRunPaths, textRunDeviceText, withoutEndSpaces, CAPTION_LETTER_SPACE } from "./bliss-text-run.js";
import { deviceRunMeasurer } from "./bliss-text-measure.js";
import { textOfXCode, textSpellingOf } from "./bliss-x-spelling.js";
import { placeCaptions } from "./bliss-caption-layout.js";

// Pre-parsed error placeholder (REFSQUARE + question mark). Parsed once at module
// load so BlissElement can clone it without importing BlissParser itself.
const ERROR_PLACEHOLDER_PARTS = BlissParser.parse('REFSQUARE;B699:3').groups[0].glyphs[0].parts;

// Head-scan code for a raw blissObj glyph: a glyph of several parts is never
// skipped, whatever code it names; a glyph of one part is matched by its own
// identity, else by its part's codeName. headScanCode is the single source
// shared with the element snapshot and the parser's scan, so the three places
// that pick a word's head stay in lockstep.
const getHeadCode = (glyph) =>
  headScanCode(glyph.glyphCode, glyph.parts?.length ?? 0, glyph.parts?.[0]?.codeName);

// Whether the string writes `value` under the option `key`: every value but a
// switch's `false`. A switch is on only when it is exactly `true`, so leaving
// its `false` out is what off already means. Anywhere else a `false` is drawn
// as the text it spells (`stroke="false"`, `aria-hidden="false"`), so a string
// that left it out would reload another picture.
const writesOptionValue = (key, value) => value !== false || !BOOLEAN_OPTION_KEYS.has(key);

// Kerning a glyph holds, which toString() writes as RK:/AK: markers ahead of
// the glyph's own token.
const glyphHoldsKerning = (glyph) =>
  glyph.options?.relativeKerning !== undefined || glyph.options?.absoluteKerning !== undefined;

// Mirrors toString()'s emission for a glyph with no parts and no code, which
// is written as a token only where something of it survives serialization: a
// bracket where it has a position (`[x=3]`) or an option serializeOptions
// writes (`key` is stripped by toJSON, and the kerning keys are written as
// markers), else `[]` after its kerning markers (`RK:3/[]`), the slot a
// reload hands the kerning back to. A head marker is written on that token.
// Whether two kerning tables hold the same rules.
const holdSameRules = (rules, others) => {
  const keys = Object.keys(rules);
  return keys.length === Object.keys(others).length
    && keys.every((key) => Object.hasOwn(others, key) && others[key] === rules[key]);
};

// The number that added to `from` gives `to` to the last digit, as the
// layout adds a kerning marker to a step: `plain` where it does, else the
// difference of the two, else the number next to that difference on either
// side. A sum of two rounded numbers can land beside the number it is meant
// to reach, and a coordinate is written in full, so the plain marker is not
// always the one that redraws the same. Where no number reaches `to` (a
// marker far larger than the step it leaves) the difference stands, a last
// digit off.
const addendReaching = (to, from, plain) => {
  if (from + plain === to) return plain;
  const difference = to - from;
  const lastDigit = Math.abs(difference) * Number.EPSILON * 0.75;
  return [difference, difference + lastDigit, difference - lastDigit].find((addend) => from + addend === to) ?? difference;
};

const GLYPH_OPTION_KEYS_WITHOUT_TOKEN = new Set(['key', 'relativeKerning', 'absoluteKerning']);
const emptyGlyphWritesToken = (glyph) =>
  glyph.x !== undefined || glyph.y !== undefined || glyphHoldsKerning(glyph)
    || Object.entries(glyph.options ?? {}).some(([k, v]) =>
      writesOptionValue(k, v) && !GLYPH_OPTION_KEYS_WITHOUT_TOKEN.has(k));

// A glyph the serializer writes nothing for, so no reload reads it back.
const glyphIsUnwritten = (glyph) =>
  !glyph.parts?.length && !glyph.glyphCode && !glyph.codeName && !emptyGlyphWritesToken(glyph);

// A head designation on a glyph the serializer writes nothing for has no
// written form. The rebuild drops such a designation, and so does the view
// without options, which empties glyphs on its own working copy and has to
// lose exactly what the rebuild of a builder cleared in place loses.
const designationIsUnwritten = (glyph) => glyph.isHeadGlyph === true && glyphIsUnwritten(glyph);

// Serialize an options object to [key=val;key2=val2] DSL format.
function serializeOptions(opts, skipKeys) {
  if (!opts) return '';
  const entries = Object.entries(opts);
  const filtered = entries.filter(([k, v]) =>
    writesOptionValue(k, v) && !(skipKeys?.has(k))
  );
  if (filtered.length === 0) return '';
  const parts = filtered.map(([k, v]) => v === true ? k : `${k}=${serializeOptionValue(v)}`);
  return `[${parts.join(';')}]`;
}

// The bracket a word, a character or the composition itself serializes to,
// position included. Those three levels have no coordinate spelling, so the
// `[x=N]` option is the only way a position can be written there, while the
// value itself lives on the promoted numeric field: a position handed in as a
// field on the composition object has no bag entry to emit from, and used to
// render and then vanish the moment the composition was written out.
//
// The position takes a fixed leading slot rather than the one it was typed in,
// which is the same canonicalization a part's coordinate suffix already does:
// the bracket then reads the same however the position arrived, which is the
// whole point, and a field-entered position has no typed slot to inherit.
function serializeOptionsWithPosition(node, skipKeys) {
  const position = {};
  if (node?.x !== undefined) position.x = node.x;
  if (node?.y !== undefined) position.y = node.y;
  if (Object.keys(position).length === 0) return serializeOptions(node?.options, skipKeys);
  return serializeOptions({ ...position, ...node.options }, skipKeys);
}

// Renders one layer's attributes as markup, from [name, value] pairs or a
// map. None yields an empty string, so a tag built from it closes without a
// stray space.
const formatEntries = (entries) => entries.map(([name, value]) => `${name}="${value}"`).join(' ');
const formatAttributes = (attrs) => formatEntries(Object.entries(attrs));

// A path written with attributes of its own: the tag up to where its data
// starts, then the data as its last attribute. A plain path of lines has no
// attribute but its data and is not matched.
const PATH_WITH_ATTRIBUTES = /(<path (?:[^">]|"[^"]*")* d=")[^"]*"\/>/g;
const PATH_END = '"/>';

// Writes neighbouring filled paths with the same attributes as one path: the
// letters of a word, and of the words beside it, are then one path, as the
// lines of neighbouring symbols are. A path joins the one before it when
// nothing stands between the two, it states a fill, and its attributes are
// the same text; the second then gives up its tag and its data follows the
// first's. Anything else between two letters (a path of lines, a group, a
// text element) ends the path, so the order things are painted in is kept.
const joinFilledPaths = (markup) => {
  const kept = [];
  let copied = 0;
  let previous = null;
  for (const path of markup.matchAll(PATH_WITH_ATTRIBUTES)) {
    const opening = path[1];
    const joins = previous !== null && opening.includes(' fill="')
      && previous.index + previous[0].length === path.index && previous[1] === opening;
    if (joins) {
      kept.push(markup.slice(copied, path.index - PATH_END.length));
      copied = path.index + opening.length;
    }
    previous = path;
  }
  return kept.join('') + markup.slice(copied);
};

// The smallest box ({ minX, minY, maxX, maxY }) holding every one of `boxes`;
// of none, the empty box, which holds nothing.
const unionOf = (boxes) => ({
  minX: Math.min(...boxes.map(box => box.minX)),
  minY: Math.min(...boxes.map(box => box.minY)),
  maxX: Math.max(...boxes.map(box => box.maxX)),
  maxY: Math.max(...boxes.map(box => box.maxY)),
});

// A written viewBox as four numbers, or undefined when it does not read as
// one: four values separated by whitespace or commas, each finite, and a size
// that is not negative (a negative one voids the attribute in SVG). Nothing
// written (undefined) reads as no viewBox, like any other non-number. Lenient
// beyond that on purpose. Reading a value a renderer then refuses costs
// nothing, since the renderer ignores the viewBox and the placement with it;
// refusing one a renderer reads leaves the paper short of the picture.
const parseViewBox = (written) => {
  const numbers = String(written).trim().split(/[\s,]+/).map(Number);
  if (numbers.length !== 4 || !numbers.every(Number.isFinite)) return undefined;
  const [x, y, width, height] = numbers;
  return width >= 0 && height >= 0 ? { x, y, width, height } : undefined;
};

// A layer's structural classes are the library's identifier for that element,
// so an authored class is APPENDED to them and never replaces them: replacing
// would break the embedded <style> block, every consumer selector, and the layer
// lookups downstream apps do by class. Bounded to `class` deliberately, since it
// is the only identity-bearing attribute an element carries; every other
// authored value is free to replace what the library computed.
const mergeStructuralClass = (structural, authored) =>
  authored ? `${structural} ${authored}` : structural;

// One element's emitted attributes: its structural classes, then what the
// library computed for it, then the author's raw values, which may replace a
// computed one. The class is put back afterwards so the spread cannot drop the
// structural names.
const layerAttributes = (structuralClasses, computed, authored = {}) => {
  const structural = [structuralClasses].flat().join(' ');
  return {
    ...{ class: structural, ...computed, ...authored },
    class: mergeStructuralClass(structural, authored['class']),
  };
};

// The join and cap the content group writes where no key writes its own. The
// lines inherit them, so a join or cap written on the root never reaches them.
const CONTENT_LINE_DEFAULTS = Object.freeze({ 'stroke-linejoin': 'round', 'stroke-linecap': 'round' });

// CSS's initial `stroke-width`: what a line draws at where nothing it inherits
// writes a width a renderer reads.
const INITIAL_STROKE_WIDTH = 1;

// The width a group's lines draw at where a key on the group writes one a
// renderer cannot read: the width the group inherits, from the nearest of
// `layers` (what keys write on the groups around it, nearest first) whose
// width reads as one (writtenWidth), else the initial one.
const inheritedWidth = (...layers) =>
  layers.map(attributes => writtenWidth(attributes['stroke-width'])).find(width => width !== undefined) ?? INITIAL_STROKE_WIDTH;

// Resolves which glyph carries a word-level (`;;`) overlay. A stored
// designation wins; the fallback resolves among content-bearing glyphs only,
// because serialization omits a bare empty-parts glyph, so a reparse of
// toString() resolves the head without it. Returns -1 when no glyph can
// carry the overlay (every glyph is empty).
const resolveOverlayHeadIndex = (glyphs) => {
  const marked = glyphs.findIndex(g => g.isHeadGlyph === true);
  if (marked !== -1) return marked;
  const contentIndexes = glyphs.flatMap((g, i) => (g.parts?.length ? [i] : []));
  if (!contentIndexes.length) return -1;
  return contentIndexes[resolveHeadIndex(contentIndexes.map(i => getHeadCode(glyphs[i])))];
};

// The places on an element a judge reads: its options bags (the admission
// stage), a position (the position gate) and the key written beside it (the
// key's judge). A value with no text form held there reaches that judge, which
// reports it in its own words and stores nothing of it.
const JUDGED_BAGS = new Set(['options', 'transientOptions']);
const JUDGED_FIELDS = new Set(['x', 'y', 'key']);
const LEFT_OUT = Symbol('left out');

// The one shape `toJSON()` writes: each level's list of children and the level
// they sit at. A part may hold parts of its own. A list written at another
// level is a field of your own, so nothing that walks the tree reads it.
const ELEMENT_LIST = Object.freeze({
  global: ['groups', 'group'],
  group: ['glyphs', 'character'],
  character: ['parts', 'part'],
  part: ['parts', 'part'],
});

// How a wrong shape is reported: what an entry of a level's list should be,
// and what goes with a list that is not one. A wrong part takes its whole
// character, as a malformed part does in the DSL, since the parts left could
// form another character.
const ELEMENT_NOUN = Object.freeze({
  group: 'a word (an object with a "glyphs" list)',
  character: 'a character (an object with a "parts" list)',
  part: 'a part (an object with a "codeName")',
});
const LEFT_OUT_WITH_LIST = Object.freeze({
  global: 'the composition is read with no words',
  group: 'the word is left out',
  character: 'the character is left out',
  part: 'its character is left out',
});

// An own property whatever its key spells: assigning `__proto__` on an object
// literal sets its prototype instead of storing the key.
const putOwn = (target, key, value) =>
  Object.defineProperty(target, key, { value, writable: true, enumerable: true, configurable: true });

// A plain object, a class instance or an object behind a Proxy, read key by
// key; a Date, a Map and the like are not.
const isRecord = (value) => Object.prototype.toString.call(value) === '[object Object]';

// The first failed part among `parts` and the parts they hold, at any depth.
const heldFailure = (parts = []) => {
  for (const part of parts) {
    const failure = part.errorCode ? part : heldFailure(part.parts);
    if (failure) return failure;
  }
  return undefined;
};

/**
 * The copy the constructor makes of a composition object, so nothing it does
 * reaches the caller's object. `structuredClone` made it until it met a value
 * no clone can carry (a function, a symbol, an object behind a Proxy) and threw
 * the platform's `DataCloneError`, which names no call and no key, before
 * anything had been judged. This reads the object as data instead:
 * - a plain object or a list is copied, read through a getter or a Proxy as
 *   JSON reads it: one met twice is two copies, as JSON writes it twice, so
 *   no element fills two places, and one inside itself is left out, since no
 *   save could write it;
 * - a function or a symbol is handed on where a judge reads it, to be refused
 *   there, and anywhere else is left out as JSON leaves it out: gone from an
 *   object, `null` in a list;
 * - a bigint is read as the text it spells, since no JSON save can hold one;
 * - any other object is `structuredClone`'s copy of it, or left out when it
 *   holds a value no clone can carry.
 *
 * The elements are read in the one shape `toJSON()` writes (`ELEMENT_LIST`). A
 * list that is `null` or `undefined` is read as missing, and a missing list of
 * words or characters as empty. A wrong shape is left out and handed to `warn`
 * by its path in the object: an entry that is not an element object, or is
 * inside itself, goes, a part taking its character with it, and so does the
 * unit holding a list that is not a list, except the composition, which is
 * read with no words.
 */
const readComposition = (input, warn) => {
  // The objects being read, from the composition down to the value in hand:
  // one met again among them is inside itself.
  const reading = new Set();
  const readData = (value) => {
    if (typeof value === 'bigint') return String(value);
    if (typeof value === 'function' || typeof value === 'symbol') return LEFT_OUT;
    if (value === null || typeof value !== 'object') return value;
    if (reading.has(value)) return LEFT_OUT;
    if (Array.isArray(value)) {
      const copy = [];
      reading.add(value);
      for (const item of value) {
        const read = readData(item);
        copy.push(read === LEFT_OUT ? null : read);
      }
      reading.delete(value);
      return copy;
    }
    if (isRecord(value)) {
      const copy = {};
      reading.add(value);
      for (const key of Object.keys(value)) {
        const read = readData(value[key]);
        if (read !== LEFT_OUT) putOwn(copy, key, read);
      }
      reading.delete(value);
      return copy;
    }
    try {
      return structuredClone(value);
    } catch {
      return LEFT_OUT;
    }
  };
  // Handed to its judge as written, a bigint as its text there too. Nothing is
  // copied: a judge stores only a value with a text form.
  const readJudged = (value) => (typeof value === 'bigint' ? String(value) : value);
  const refuse = (source, problem) =>
    warn({ code: WARNING_CODES.MALFORMED_ELEMENT, message: `${source} ${problem}.`, source });
  // A level's own list, each entry read as an element of the level below. A
  // wrong entry is left out; a part left out takes the element holding it,
  // which then gets LEFT_OUT for the list.
  const readEntries = (items, level, path) => {
    const read = [];
    const leftOut = level === 'part' ? 'its character is left out' : 'it is left out';
    let whole = true;
    for (const [index, item] of items.entries()) {
      const itemPath = `${path}[${index}]`;
      let element = LEFT_OUT;
      if (!isRecord(item)) refuse(itemPath, `is not ${ELEMENT_NOUN[level]}, so ${leftOut}`);
      else if (reading.has(item)) refuse(itemPath, `is inside itself (a circular reference), so ${leftOut}`);
      else element = readElement(item, level, itemPath);
      if (element !== LEFT_OUT) read.push(element);
      else if (level === 'part') whole = false;
    }
    return whole ? read : LEFT_OUT;
  };
  // An element read at its level: its own list as elements, every other field
  // as the data it holds. LEFT_OUT when a wrong shape takes it.
  const readElement = (element, level, path) => {
    const copy = {};
    reading.add(element);
    const [list, childLevel] = ELEMENT_LIST[level];
    const listPath = path ? `${path}.${list}` : list;
    let whole = true;
    for (const key of Object.keys(element)) {
      const value = element[key];
      let read;
      if (key === list) {
        if (value === null || value === undefined) continue;
        if (Array.isArray(value)) {
          read = readEntries(value, childLevel, listPath);
        } else {
          refuse(listPath, `is not a list, so ${LEFT_OUT_WITH_LIST[level]}`);
          read = LEFT_OUT;
        }
        if (read === LEFT_OUT && level !== 'global') whole = false;
      } else if (JUDGED_BAGS.has(key) && isRecord(value)) {
        read = {};
        for (const name of Object.keys(value)) putOwn(read, name, readJudged(value[name]));
      } else if (JUDGED_FIELDS.has(key)) {
        read = readJudged(value);
      } else {
        read = readData(value);
      }
      if (read !== LEFT_OUT) putOwn(copy, key, read);
    }
    reading.delete(element);
    if (!whole) return LEFT_OUT;
    // A code name is read as a string reads one: the two characters the
    // library keeps for its own marks cannot be written, so a name holding one
    // is some other name, and nothing can name the text part's own code.
    for (const field of ['codeName', 'glyphCode']) {
      if (typeof copy[field] === 'string') copy[field] = withoutReservedMarks(copy[field]);
    }
    // A word's `text` is where an earlier shape of this object kept the
    // word's caption. It is read as the caption option, the one place a
    // caption is kept now, so no save writes the field back. The option wins
    // where both are written, as it does over a block in a string.
    if (level === 'group' && Object.hasOwn(copy, 'text')) {
      const { text } = copy;
      delete copy.text;
      const textPath = `${path}.text`;
      const options = isRecord(copy.options) ? copy.options : {};
      if (text === null || text === undefined) {
        // read as missing, like a list that is null
      } else if (typeof text !== 'string') {
        refuse(textPath, 'is not a string, so it is left out');
      } else if (Object.hasOwn(options, 'caption')) {
        warn({
          code: WARNING_CODES.MULTIPLE_CAPTIONS,
          message: `${textPath} ("${text}") is left out: the word's options hold a caption, and one word takes one caption.`,
          source: textPath,
        });
      } else {
        putOwn(options, 'caption', text);
        copy.options = options;
      }
    }
    // A part that holds a text and names no code is an inline text. Its text
    // must be one a string can write between its marks: that is the only
    // spelling an inline text has, so every save can write what was read
    // here. Which part it may stand in is judged with the parts, as a string's
    // is (#lettersOfTextCharacter).
    if (level === 'part' && Object.hasOwn(copy, 'text') && copy.codeName === undefined) {
      if (typeof copy.text !== 'string' || !fitsShortForm('text', copy.text)) {
        refuse(path, 'holds a text that cannot be written between "!" marks (an empty one, one that is not a string, or one where a "!" is followed by "/", ";", "^", ":" or "{"), so its character is left out');
        return LEFT_OUT;
      }
    }
    // A missing list is an empty one, except where what it means waits on the
    // element's code: a part with none is drawn from its code, and a character
    // with none is read once its code is (#normalizePartlessGlyphs).
    if (level === 'global' || level === 'group') copy[list] ??= [];
    return copy;
  };
  return readElement(input, 'global', '');
};

// Note: BlissSVGBuilder.LIB_VERSION is attached at the public entry point
// (src/index.js), not declared here. Code that imports the class directly
// from this file (e.g. internal tests) will see LIB_VERSION as undefined.
// External consumers always go through src/index.js, where the static is set.
class BlissSVGBuilder {
  #processedOptions;
  // Where the global walk puts each global key, rebuilt together on every pass:
  // the root <svg>'s attributes, the content group's, the `<target>--<attribute>`
  // values for every other target (grouped by target and applied at that
  // target's emission point), a bare vector-effect for the content's paths,
  // and the link attributes for the <a> around the content group.
  #rootAttributes = {};
  #contentAttributes = {};
  #layerAttributes = {};
  #globalVectorEffect;
  #globalAnchorAttributes = {};
  #sharedOptions;
  #mutationCtx;
  #warnings = [];
  // Warnings raised by mutation operations (e.g. mergeWithNext dropping an
  // absorbed word-level overlay). Unlike #warnings, these are NOT reset by
  // #rebuild — they record one-time data-loss events for the builder's
  // lifetime, since the lost data leaves no trace in the rebuilt tree.
  #mutationWarnings = [];
  #generation = 0;
  // The captions this build draws (#resolveCaptions), null where it draws
  // none, and where its words stand in the element tree (#wordStretches).
  #captions = null;
  #wordStretchCache = null;
  // What can draw a letter with no built-in shape, for this build: the app's
  // text drawer, wrapped so that it is asked once for a text (#rebuild).
  #textEnv = {};
  #captionEnv = {};

  // One options bag with every refused text value reported and removed. The bag
  // is copied rather than edited, and only when something was actually refused,
  // so the caller's own tree is never reshaped by a pass that only judges.
  // The copy is defensive rather than load-bearing, and measured so: the one
  // caller replaces the bag it passed in on the next line, so editing in place
  // diverges on nothing constructible today. It stays because a second caller
  // would not know that.
  //
  // Two kinds of value reach it. One is a library option written as a bare key
  // (`[background]`): readable text, so ingest keeps it for the author to
  // correct, and it is refused here, where the option is dispatched, on every
  // load, as a bare number option is by its own judge. The other is a value
  // with no text form, which the admission stage refuses where the composition
  // is built, on every entry point, so it can only arrive in a bag that never
  // passed ingest: the library's own module data, the built-in definitions'
  // `defaultOptions` (a `define()` call is admitted, the built-in table is
  // written straight into the registry) and the error-placeholder parts. Both
  // reach an author's composition, so the backstop is kept and the two gates
  // are held to one rule by sharing the predicate and the name test below. The
  // name test is told whether the bag is the root's, the one place the
  // library's stamp is a refused name.
  #withoutRefusedTextValues(rawOptions, isRoot) {
    let kept = rawOptions;
    for (const [key, value] of Object.entries(rawOptions)) {
      if (optionNameIsAlreadyRefused(key, isRoot ? 'global' : undefined)) continue;
      const refusal = judgeTextOptionValue(key, value);
      if (!refusal) continue;
      this.#warnings.push(refusal);
      if (kept === rawOptions) kept = { ...rawOptions };
      delete kept[key];
    }
    return kept;
  }

  // Processes raw options (kebab-case) into two bags that cannot collide.
  //
  // `processed` holds what the library computed, under internal camelCase names;
  // `authored` holds every key we do not curate, spelled exactly as the author
  // wrote it and escaped. One bag held both before, so an author writing a
  // curated option in its internal spelling (`[strokeWidth=1]`, `[marginTop=3]`)
  // landed on the value the library had computed under that same name: the
  // string won, and the arithmetic downstream either concatenated it into the
  // viewBox or threw. Two bags make that impossible by construction rather than
  // by a skip list somebody has to maintain.
  //
  // Bulk options expanded here (not in output): 'margin', 'crop', 'grid-color', 'grid-stroke-width'.
  // @param {boolean} addBuilderDefaults - If true, adds defaults for builder-level options (grid, etc.)
  // @returns {{processed: Object, authored: Object}}
  #processOptions(rawOptions = {}, addBuilderDefaults = false) {
    const processed = {};
    const authored = {};

    // The string half of the value gate, run before the dispatch below so a
    // refused value is simply not there when its own branch looks for it: the
    // option falls back exactly as if it had never been written, which is the
    // same shape the numeric half already has. One sweep rather than one call
    // per branch, because the names it covers are DERIVED (every curated option
    // that is neither a number nor a switch, plus every name the library does
    // not curate at all) and a per-branch edit is a list somebody has to keep.
    //
    // It runs HERE, where the option is dispatched, and not at ingest, because
    // whether a value is legal depends on which option it is: `true` is right
    // for `grid` and wrong for `color`. Ingest resolves names and knows none of
    // that, and it sits upstream of the numeric half, so refusing there would
    // replace that half's well-worded refusals with one generic one.
    rawOptions = this.#withoutRefusedTextValues(rawOptions, addBuilderDefaults);

    // stroke-width: honoured exactly as written, or refused and reported. The
    // old 0.1-1.5 clamp was what made the raw value unreachable: a name the
    // library curates was also the only spelling of it, so an author who
    // wanted a heavier stroke had no second channel to ask through.
    //
    // A negative width is refused rather than floored to 0. Flooring was the
    // same silent substitution the ceiling made, one step further down, and it
    // mattered here because the value feeds path geometry as well as the
    // attribute: a dot's radius is derived from it, so a negative one reaches
    // the path data as a negative arc radius and conformant renderers drop the
    // whole glyph. A refusal falls back to the width the element would have had
    // anyway, which is the library default at the root and whatever is
    // inherited below it.
    if ('stroke-width' in rawOptions) {
      const refusal = judgeNumericOptionValue('stroke-width', rawOptions['stroke-width']);
      if (refusal) this.#warnings.push(refusal);
      else processed.strokeWidth = Number(rawOptions['stroke-width']);
    }

    // The dot and spacing family: honoured exactly as written, or refused and
    // reported. Both bounds are gone. The ceilings rewrote a written value in
    // silence, and the floor at 0 did the same thing to a negative one; a
    // refusal falls back to the value the option would have had without it,
    // which the consumer's own default supplies. `judgeNumericOptionValue`
    // also answers the "is this a number at all" question the old `!isNaN`
    // guard answered silently.
    if ('dot-extra-width' in rawOptions) {
      const refusal = judgeNumericOptionValue('dot-extra-width', rawOptions['dot-extra-width']);
      if (refusal) this.#warnings.push(refusal);
      else processed.dotExtraWidth = Number(rawOptions['dot-extra-width']);
    }

    // sdot-extra-width: the small-dot override of the dot-extra-width half-default
    if ('sdot-extra-width' in rawOptions) {
      const refusal = judgeNumericOptionValue('sdot-extra-width', rawOptions['sdot-extra-width']);
      if (refusal) this.#warnings.push(refusal);
      else processed.sdotExtraWidth = Number(rawOptions['sdot-extra-width']);
    }

    // dot-width / sdot-width: absolute rendered dot diameter
    if ('dot-width' in rawOptions) {
      const refusal = judgeNumericOptionValue('dot-width', rawOptions['dot-width']);
      if (refusal) this.#warnings.push(refusal);
      else processed.dotWidth = Number(rawOptions['dot-width']);
    }

    if ('sdot-width' in rawOptions) {
      const refusal = judgeNumericOptionValue('sdot-width', rawOptions['sdot-width']);
      if (refusal) this.#warnings.push(refusal);
      else processed.sdotWidth = Number(rawOptions['sdot-width']);
    }

    if ('char-space' in rawOptions) {
      const refusal = judgeNumericOptionValue('char-space', rawOptions['char-space']);
      if (refusal) this.#warnings.push(refusal);
      else processed.charSpace = Number(rawOptions['char-space']);
    }

    if ('word-space' in rawOptions) {
      const refusal = judgeNumericOptionValue('word-space', rawOptions['word-space']);
      if (refusal) this.#warnings.push(refusal);
      else processed.wordSpace = Number(rawOptions['word-space']);
    }

    // `default` is the font's own spacing, which is what the tree lays out
    // with nothing handed to it.
    if ('letter-space' in rawOptions) {
      const refusal = judgeNumericOptionValue('letter-space', rawOptions['letter-space']);
      if (refusal) this.#warnings.push(refusal);
      else if (rawOptions['letter-space'] !== 'default') processed.letterSpace = Number(rawOptions['letter-space']);
    }

    // The older name of letter-space. A value it honours was stored as
    // letter-space where the bag was filled, so one that is still here is one
    // it refuses: kept as written, and reported on every load.
    if ('external-glyph-space' in rawOptions) {
      const refusal = judgeNumericOptionValue('external-glyph-space', rawOptions['external-glyph-space']);
      if (refusal) this.#warnings.push(refusal);
    }

    // The margin family. A margin is an OFFSET in the policy table, so a
    // negative one is honoured and pushes the viewBox outwards; only a
    // non-finite value or something that is not a number at all is refused.
    // margin: Sets ALL 4 margins
    if ('margin' in rawOptions) {
      const refusal = judgeNumericOptionValue('margin', rawOptions['margin']);
      if (refusal) this.#warnings.push(refusal);
      else {
        const m = Number(rawOptions['margin']);
        processed.marginTop = m;
        processed.marginBottom = m;
        processed.marginLeft = m;
        processed.marginRight = m;
      }
    }

    // Individual margins (override the above if present). A refusal assigns
    // NOTHING rather than a fallback, which is what lets an accepted bulk
    // `margin` still stand underneath it: writing `undefined` here would read
    // as "no margin" downstream and quietly undo a value the author did write.
    for (const side of ['top', 'bottom', 'left', 'right']) {
      const key = `margin-${side}`;
      if (!(key in rawOptions)) continue;
      const refusal = judgeNumericOptionValue(key, rawOptions[key]);
      if (refusal) this.#warnings.push(refusal);
      else processed[`margin${side[0].toUpperCase()}${side.slice(1)}`] = Number(rawOptions[key]);
    }

    // min-width: a LENGTH, so a negative one is refused rather than floored to
    // 0. The floor made no visible difference, because a refused min-width
    // falls back to 0 anyway, but it was still a value the library substituted
    // without saying so.
    if ('min-width' in rawOptions) {
      const refusal = judgeNumericOptionValue('min-width', rawOptions['min-width']);
      if (refusal) this.#warnings.push(refusal);
      else processed.minWidth = Number(rawOptions['min-width']);
    }

    // Boolean options: [option] = true, absence = false
    if (rawOptions.center === true) {
      processed.center = true;
    }
    if (rawOptions.grid === true) {
      processed.grid = true;
    }
    if (rawOptions['error-placeholder'] === true) {
      processed.errorPlaceholder = true;
    }

    // Grid colors - hierarchy: bulk → category → specific
    // Only process if builder defaults requested or if grid options present
    if (addBuilderDefaults || Object.keys(rawOptions).some(k => k.startsWith('grid-'))) {
      // Start with defaults
      let skyColor = "#858585";
      let earthColor = "#858585";
      let majorColor = "#c7c7c7";  // major grid (non-semantic)
      let mediumColor = "#ebebeb";
      let minorColor = "#ebebeb";

      // Apply bulk option (sets all grid colors)
      if ('grid-color' in rawOptions) {
        const gc = rawOptions['grid-color'];
        skyColor = earthColor = majorColor = mediumColor = minorColor = gc;
      }

      // Apply category option for major grids (overrides bulk for major lines)
      if ('grid-major-color' in rawOptions) {
        const gmc = rawOptions['grid-major-color'];
        skyColor = earthColor = majorColor = gmc;
      }

      // Apply category option for medium grid (overrides bulk)
      if ('grid-medium-color' in rawOptions) {
        mediumColor = rawOptions['grid-medium-color'];
      }

      // Apply category option for minor grid (overrides bulk)
      if ('grid-minor-color' in rawOptions) {
        minorColor = rawOptions['grid-minor-color'];
      }

      // Apply specific options (most specific, override everything)
      if ('grid-sky-color' in rawOptions) {
        skyColor = rawOptions['grid-sky-color'];
      }

      if ('grid-earth-color' in rawOptions) {
        earthColor = rawOptions['grid-earth-color'];
      }

      // Assign to processed object (escaped for safe SVG output)
      processed.gridSkyColor = escapeHtml(skyColor);
      processed.gridEarthColor = escapeHtml(earthColor);
      processed.gridMajorColor = escapeHtml(majorColor);
      processed.gridMediumColor = escapeHtml(mediumColor);
      processed.gridMinorColor = escapeHtml(minorColor);
    }

    // Grid stroke widths - same hierarchy pattern
    // Only process if builder defaults requested or if grid options present
    if (addBuilderDefaults || Object.keys(rawOptions).some(k => k.startsWith('grid-'))) {
      // Start with defaults
      let skyWidth = 0.166;
      let earthWidth = 0.166;
      let majorWidth = 0.166;  // major grid (non-semantic)
      let mediumWidth = 0.166;
      let minorWidth = 0.166;

      // Every width is judged before it is allowed to move an accumulator, so
      // a refused value leaves whatever the level below it put there standing:
      // a bad `grid-sky-stroke-width` falls back to the bulk width if one was
      // accepted, and to the default otherwise, exactly as if it had never been
      // written. Returns undefined for both "not written" and "refused",
      // because the caller does the same thing in either case.
      //
      // These six had no check at all before. A written value went straight
      // through `Number()`, so `[grid;grid-stroke-width=abc]` stamped
      // stroke-width="NaN" on every line the option named, in silence.
      const gridStrokeWidth = (key) => {
        if (!(key in rawOptions)) return undefined;
        const refusal = judgeNumericOptionValue(key, rawOptions[key]);
        if (refusal) {
          this.#warnings.push(refusal);
          return undefined;
        }
        return Number(rawOptions[key]);
      };

      // Apply bulk option (sets all grid widths)
      const bulkWidth = gridStrokeWidth('grid-stroke-width');
      if (bulkWidth !== undefined) {
        skyWidth = earthWidth = majorWidth = mediumWidth = minorWidth = bulkWidth;
      }

      // Apply category option for major grids (overrides bulk for major lines)
      const categoryMajorWidth = gridStrokeWidth('grid-major-stroke-width');
      if (categoryMajorWidth !== undefined) {
        skyWidth = earthWidth = majorWidth = categoryMajorWidth;
      }

      // Apply category option for medium grid (overrides bulk)
      const categoryMediumWidth = gridStrokeWidth('grid-medium-stroke-width');
      if (categoryMediumWidth !== undefined) {
        mediumWidth = categoryMediumWidth;
      }

      // Apply category option for minor grid (overrides bulk)
      const categoryMinorWidth = gridStrokeWidth('grid-minor-stroke-width');
      if (categoryMinorWidth !== undefined) {
        minorWidth = categoryMinorWidth;
      }

      // Apply specific options (most specific, override everything)
      const specificSkyWidth = gridStrokeWidth('grid-sky-stroke-width');
      if (specificSkyWidth !== undefined) {
        skyWidth = specificSkyWidth;
      }

      const specificEarthWidth = gridStrokeWidth('grid-earth-stroke-width');
      if (specificEarthWidth !== undefined) {
        earthWidth = specificEarthWidth;
      }

      // Assign to processed object
      processed.gridSkyStrokeWidth = skyWidth;
      processed.gridEarthStrokeWidth = earthWidth;
      processed.gridMajorStrokeWidth = majorWidth;
      processed.gridMediumStrokeWidth = mediumWidth;
      processed.gridMinorStrokeWidth = minorWidth;
    }

    // grid-shift: an OFFSET in grid units, so a negative one moves the grid
    // left and up; only a non-finite value or something that is not a number
    // at all is refused, and a refused one leaves the grid where it was.
    if ('grid-shift' in rawOptions) {
      const refusal = judgeNumericOptionValue('grid-shift', rawOptions['grid-shift']);
      if (refusal) this.#warnings.push(refusal);
      else processed.gridShift = Number(rawOptions['grid-shift']);
    }

    // crop: Sets ALL 4 crop values (number or 'auto')
    if ('crop' in rawOptions) {
      const c = rawOptions['crop'];
      if (c === 'auto') {
        processed.cropTop = 'auto';
        processed.cropBottom = 'auto';
        processed.cropLeft = 'auto';
        processed.cropRight = 'auto';
      } else if (c === 'auto-vertical') {
        processed.autoVertical = true;
      } else if (c === 'compact') {
        processed.cropCompact = true;
      } else {
        // Those three are the whole of crop's non-numeric vocabulary, so
        // anything else is judged as a number. The gate runs BEHIND the string
        // arms rather than in front of them, or it would refuse all three.
        // The old `!isNaN(c)` tail dropped `[crop=nonsense]` without a word.
        const refusal = judgeNumericOptionValue('crop', c);
        if (refusal) this.#warnings.push(refusal);
        else {
          const n = Number(c);
          processed.cropTop = n;
          processed.cropBottom = n;
          processed.cropLeft = n;
          processed.cropRight = n;
        }
      }
    }

    // Individual crop values (override the above if present).
    // 'auto' is a legal value here and the only string one; everything else is
    // judged as a number, which is what the old unconditional `Number(val)`
    // skipped: `[crop-top=aut0]` reached the viewBox as NaN, in silence.
    //
    // A refusal returns undefined and the caller assigns NOTHING, which is what
    // lets an accepted bulk `crop` still stand underneath: assigning undefined
    // would overwrite the value `crop=2` had already put there.
    const resolveCropValue = (key, val) => {
      if (val === 'auto') return 'auto';
      const refusal = judgeNumericOptionValue(key, val);
      if (refusal) {
        this.#warnings.push(refusal);
        return undefined;
      }
      return Number(val);
    };
    for (const side of ['top', 'bottom', 'left', 'right']) {
      const key = `crop-${side}`;
      if (!(key in rawOptions)) continue;
      const value = resolveCropValue(key, rawOptions[key]);
      if (value !== undefined) {
        processed[`crop${side[0].toUpperCase()}${side.slice(1)}`] = value;
      }
    }

    // Other string options
    if ('color' in rawOptions) {
      processed.color = escapeHtml(rawOptions.color);
    }
    if ('background' in rawOptions) {
      processed.background = escapeHtml(rawOptions.background); // empty string => transparent background
    }
    if ('background-top' in rawOptions) {
      processed.backgroundTop = escapeHtml(rawOptions['background-top']);
    }
    if ('background-mid' in rawOptions) {
      processed.backgroundMid = escapeHtml(rawOptions['background-mid']);
    }
    if ('background-bottom' in rawOptions) {
      processed.backgroundBottom = escapeHtml(rawOptions['background-bottom']);
    }
    if ('text' in rawOptions) {
      processed.text = escapeHtml(rawOptions.text);
    }
    if ('svg-desc' in rawOptions) {
      processed.svgDesc = escapeHtml(rawOptions['svg-desc']);
    }
    if ('svg-title' in rawOptions) {
      processed.svgTitle = escapeHtml(rawOptions['svg-title']);
    }

    // The caption keys: judged here, computed nowhere. None enters the
    // computed bag, which is handed down from an element to everything inside
    // it, and nothing of a caption is a default for what stands below it: the
    // picture's caption is the whole line's and not each word's, and a word's
    // caption size is not its characters'. Whoever lays a caption out reads
    // each key from the element it was written on. The caption's text and its
    // color are text options, judged by the sweep above.
    for (const key of ['caption-span', 'caption-offset', 'caption-size']) {
      if (!(key in rawOptions)) continue;
      const refusal = judgeNumericOptionValue(key, rawOptions[key]);
      if (refusal) this.#warnings.push(refusal);
    }

    // The keyword options, processed under their programmatic names
    // (`backgroundArea`, `linkArea`). A value that is not one of the option's
    // words is refused and reported, and the option keeps the value it would
    // have had without it. Read from the registry, so an option added there
    // is judged the day it lands rather than ignored in silence; never
    // escaped, since an honoured value is one of its words. A caption's two
    // (`caption-position`, `caption-fallback`) are judged with the rest and,
    // like every caption key, computed nowhere.
    for (const key of KEYWORD_OPTION_VALUES.keys()) {
      if (!(key in rawOptions)) continue;
      const refusal = judgeKeywordOptionValue(key, rawOptions[key]);
      if (refusal) this.#warnings.push(refusal);
      else if (!Object.hasOwn(BlissSVGBuilder.#CAPTION_KEY_HOMES, key)) processed[programmaticOptionKey(key)] = rawOptions[key];
    }

    // The paddings, how far a word's, character's or part's background or link
    // area reaches past what it surrounds, processed under their programmatic
    // names (`backgroundPadding`, `linkPadding`). LENGTHS: a negative one is
    // refused, and 0 is honoured, an area hugging what it surrounds. A refusal
    // assigns nothing, so the area takes the padding it would have had anyway.
    for (const key of ['background-padding', 'link-padding']) {
      if (!(key in rawOptions)) continue;
      const refusal = judgeNumericOptionValue(key, rawOptions[key]);
      if (refusal) this.#warnings.push(refusal);
      else processed[programmaticOptionKey(key)] = Number(rawOptions[key]);
    }

    // SVG element height (presentation size, not viewBox). A LENGTH: the root
    // width is derived from it, so a negative one emitted a negative width and
    // height on the <svg> itself. Zero is legal and draws an empty picture.
    if ('svg-height' in rawOptions) {
      const refusal = judgeNumericOptionValue('svg-height', rawOptions['svg-height']);
      if (refusal) this.#warnings.push(refusal);
      else processed.svgHeight = Number(rawOptions['svg-height']);
    }

    // Promoted by the parser, not written by the author: these two are
    // library-resolved numbers and belong with the computed values. The curated
    // set does not list them, because it lists what this method dispatches on
    // and kerning is resolved earlier, so without this they fall through the
    // loop below into the author's bag, ship as `<g relativeKerning="3">` and
    // move nothing.
    for (const key of ['relativeKerning', 'absoluteKerning']) {
      // Own-key test, not `in`, which walks the prototype chain.
      if (Object.hasOwn(rawOptions, key)) processed[key] = rawOptions[key];
    }

    // Everything the library does not curate keeps the author's exact spelling
    // (fill, opacity, stroke-dasharray, a data attribute, a camelCase SVG name).
    // String values are escaped here at the input boundary so downstream code can use them safely.
    // Numeric values pass through as-is — they're used for calculations, not SVG markup.
    //
    // ONE kind of key reaches here meaning a curated option and not setting one:
    // a name the computed bag uses for a crop value (`autoVertical` for
    // `crop=auto-vertical`), written as an option. It is not a spelling of a
    // NAME, so ingest has nothing to resolve, and no route reads it as the crop:
    // it reached the renderer only while the author's options and the computed
    // ones shared a bag, which was an accident rather than a design. Reported
    // HERE rather than at an emitter: this pass runs once per rebuild and
    // reaches every scope, where the emitters run per render and are spread
    // across two files. The key is left in the bag, so it still
    // round-trips, re-warns on reparse and is emitted as written; a usable
    // attribute name reaches the markup as typed, which is the pass-through rule
    // and not an exception to it.
    //
    // A curated option written in its PROGRAMMATIC spelling was reported here
    // too, for as long as one channel could still deliver such a key. Object
    // input was that channel and now resolves the name on the way in like the
    // rest, so nothing can reach this loop under a curated camelCase name and
    // the arm that said so is retired.
    for (const [key, value] of Object.entries(rawOptions)) {
      if (KNOWN_OPTION_KEYS.has(key)) continue;
      const internalOnly = INTERNAL_ONLY_SPELLINGS.get(key);
      if (internalOnly) {
        this.#warnings.push({
          code: WARNING_CODES.MISPLACED_OPTION_SPELLING,
          message: `"${key}" is the library's internal name for "${internalOnly}", not an option, so it was emitted as written and sets nothing. Write "${internalOnly}" instead.`,
          source: key,
        });
      }
      authored[key] = typeof value === 'string' ? escapeHtml(value) : value;
    }

    return { processed, authored };
  }

  // Recursively process options at all levels (groups, glyphs, parts), down
  // each level's own list only: one written at another level is a field of
  // your own, which nothing judges.
  //
  // `lettersOfRuns` holds the text parts of a word's letter characters whose
  // line breaks the word has reported (see #letterRunsOf).
  #processAllOptions(obj, level, lettersOfRuns) {
    const isTopLevel = level === 'global';
    // A transient option is an ordinary option that never serializes, so it
    // joins the node's options HERE, on the render clone, and is processed,
    // escaped and normalized by everything downstream exactly like one. The
    // authoring tree keeps the two bags apart, which is what keeps the
    // serializers from ever seeing a transient value.
    //
    // Transient wins at the key level, because an overlay that lost to what it
    // overlays could not do its job. Above the key the existing precedence is
    // unchanged and channel-blind: an explicitly-named attribute still beats an
    // alias of it, and a specific option still beats the bulk one it refines.
    //
    // A node may carry a transient bag and no options at all, so this runs
    // before the `if (obj.options)` guard and creates the object.
    if (obj.transientOptions) {
      obj.options = { ...(obj.options ?? {}), ...obj.transientOptions };
    }
    // Neighbouring letter characters of a word are one text, however they
    // were written: a line break among them is reported once, for that text,
    // and not again by the letter it is.
    if (Array.isArray(obj.glyphs)) {
      lettersOfRuns = new Set();
      for (const run of letterRunsOf(obj.glyphs)) {
        this.#reportText(run.map(({ part }) => part.text).join(''));
        for (const { part } of run) lettersOfRuns.add(part);
      }
    }
    // A text that stands in no run of letters (a later part, the letter of a
    // character with a second base part) is a text of its own. One the
    // parser refused is not drawn, and reports that alone.
    if (obj.codeName === TEXT_PART_CODE && obj.error === undefined && !lettersOfRuns?.has(obj)) this.#reportText(obj.text);
    if (obj.options) {
      // Extract key from options (key is element identity, not an SVG option).
      // It names the element by its text: a composition object stores the
      // type it was written in, and `5` and `'5'` are one name. An empty text
      // names nothing, so the element keeps its own key, which survives a
      // rebuild where a key generated here would not. A key written bare
      // names nothing either, and is reported: it stays in the composition,
      // as a bare `[background]` does, so it is reported on every rebuild
      // until a key is set over it or it is removed.
      if (obj.options.key !== undefined) {
        if (obj.options.key === true) this.#warnings.push(bareElementKeyRefusal());
        obj.key = BlissSVGBuilder.#drawnKey(obj);
        delete obj.options.key;
      }
      // Two guards judge a NAME, and an emitter that honours either one simply
      // never writes the attribute. Reporting them HERE is what makes that
      // visible: this pass runs once per rebuild and reaches every scope,
      // where the emitters run per render and are spread across two files.
      // The key is left in place, so it still round-trips and re-warns on
      // reparse rather than vanishing from a stored composition. The transient
      // channel is already reported by #normalizeTransientInvariant, which runs
      // earlier and has removed its own offenders by now, so nothing is
      // reported twice.
      for (const [key, value] of Object.entries(obj.options)) {
        // A target key is judged on the half after the LAST `--`, since the
        // prefix is routing rather than markup: `grid-line--sky--onclick` must
        // be judged on `onclick`. When the prefix names no target, the whole key
        // is not an attribute name either, so judging it here would report the
        // wrong defect on top of the UNKNOWN_LAYER the split loop raises. The
        // split loop reads the global bracket alone; below it, the one layer key
        // the scope judge keeps is an element background's, so an unresolved one
        // (`element-background--`, no attribute) is reported here, in its words.
        const target = isLayerAttributeKey(key) ? parseLayerAttributeKey(key) : null;
        if (isLayerAttributeKey(key) && !target) {
          if (!isTopLevel) this.#warnings.push(layerKeyNameRefusal(key));
          continue;
        }
        const name = target ? target.attribute : key;
        if (!isSafeAttributeName(name)) {
          this.#warnings.push({
            code: WARNING_CODES.UNSAFE_ATTRIBUTE_NAME,
            message: unsafeAttributeNameMessage(key),
            source: key,
          });
          continue;
        }
        // A name that declares what the document IS breaks the file wherever
        // it lands, so the guard reaches every scope rather than the root
        // alone. Global scope is judged in the split loop below instead, on
        // the name actually emitted, since an alias there can rename the key.
        if (!isTopLevel && isDocumentDefiningAttribute(name)) {
          this.#warnings.push({
            code: WARNING_CODES.RESERVED_ATTRIBUTE_NAME,
            message: reservedAttributeMessage(name),
            source: key,
          });
        }
      }
      this.#reportCaptionKeys(obj, level);
      // The options are replaced by the computed ones just below, and those
      // hold no caption key. So what this element writes for a caption, a
      // transient value included, is kept here for whoever lays the captions
      // out, at the two levels a caption is at home.
      if (level === 'global' || level === 'group') {
        const captionOptions = Object.fromEntries(
          CAPTION_OPTION_KEYS.filter((key) => Object.hasOwn(obj.options, key)).map((key) => [key, obj.options[key]]));
        if (Object.keys(captionOptions).length > 0) obj.captionOptions = captionOptions;
      }
      const { processed, authored } = this.#processOptions(obj.options, isTopLevel);
      obj.options = processed;
      // Below the global bracket, where the split loop does not reach, an
      // element background's keys leave the element's own attributes for the
      // backgrounds inside it (#takeBackgroundKeys).
      const backgroundKeys = isTopLevel ? null : BlissSVGBuilder.#takeBackgroundKeys(authored);
      if (backgroundKeys) obj.backgroundKeys = backgroundKeys;
      // Assigned unconditionally on every node that carries options, so the
      // field is present or the node had no options at all. Every reader still
      // guards with `?? {}`, because the second case is ordinary.
      obj.authoredOptions = authored;
    }
    const [children, childLevel] = ELEMENT_LIST[level];
    for (const child of obj[children] ?? []) this.#processAllOptions(child, childLevel, lettersOfRuns);
  }

  // What one text reports, as it is drawn: a line break in it, and the
  // letters nothing can draw, each once for the text.
  #reportText(text) {
    const written = '!' + text + '!';
    this.#reportLineBreak(text, written, 'an inline text');
    this.#reportMissingLetters(layoutTextRun(text, TEXT_EM_SIZE, this.#textEnv).missing, written, 'an inline text');
  }

  // Where each caption key is at home: a caption belongs to a word, or to the
  // whole picture as the caption of the whole line; the count of words it spans
  // belongs to the word its caption is written on. The five that place and
  // style a caption are at home where a caption is: on a word, for the caption
  // written there, and on the whole picture, for every caption of the line.
  static #CAPTION_VALUE_HOME = Object.freeze({
    levels: ['group', 'global'],
    outcome: 'not acted on',
    reason: 'it is for a caption, and a caption belongs to a word, or to the whole picture',
  });
  static #CAPTION_KEY_HOMES = Object.freeze({
    caption: { levels: ['group', 'global'], outcome: 'not drawn', reason: 'a caption belongs to a word, or to the whole picture' },
    'caption-span': { levels: ['group'], outcome: 'not acted on', reason: 'it counts words from the word its caption is written on' },
    'caption-position': BlissSVGBuilder.#CAPTION_VALUE_HOME,
    'caption-offset': BlissSVGBuilder.#CAPTION_VALUE_HOME,
    'caption-fallback': BlissSVGBuilder.#CAPTION_VALUE_HOME,
    'caption-size': BlissSVGBuilder.#CAPTION_VALUE_HOME,
    'caption-color': BlissSVGBuilder.#CAPTION_VALUE_HOME,
  });

  // Reports a caption key written where no caption is laid out. The key is
  // readable text on a real element, so it stays in the composition and every
  // save writes it back where it stood; it is reported here, on every build,
  // because nothing draws it. A value its own judge refuses is left to that
  // refusal: it would not be used at its home either, so the place is not
  // what is wrong with it.
  #reportCaptionKeys(node, level) {
    for (const [key, home] of Object.entries(BlissSVGBuilder.#CAPTION_KEY_HOMES)) {
      if (!Object.hasOwn(node.options, key)) continue;
      const value = node.options[key];
      if (judgeNumericOptionValue(key, value) ?? judgeTextOptionValue(key, value) ?? judgeKeywordOptionValue(key, value)) continue;
      const written = `${key}=${textOfValue(value)}`;
      if (key === 'caption') this.#reportLineBreak(textOfValue(value), written, 'a caption');
      // A word that holds no character has nothing a caption can be drawn
      // with, so a caption written on one is kept there and reported too.
      const onEmptyWord = key === 'caption' && level === 'group' && !(node.glyphs?.length > 0);
      if (home.levels.includes(level) && !onEmptyWord) continue;
      const where = onEmptyWord
        ? 'on a word that holds no character'
        : `at ${level} level: ${home.reason}`;
      this.#warnings.push({
        code: WARNING_CODES.MISPLACED_CAPTION,
        message: `Caption option (${written}) kept and ${home.outcome} ${where}.`,
        source: written,
      });
    }
  }

  // The caption a word carries as a text, written the way a report names an
  // option, or undefined: for a word with no caption, and for a caption whose
  // value is refused where it is judged.
  static #writtenCaption(options = {}) {
    if (!Object.hasOwn(options, 'caption') || judgeTextOptionValue('caption', options.caption)) return undefined;
    return `caption=${textOfValue(options.caption)}`;
  }

  // One caption value as an element wrote it, as text, or undefined: where it
  // wrote none, and where the one it wrote is refused where it is judged, so
  // that the value next in line stands.
  static #captionValue(options = {}, key) {
    if (!Object.hasOwn(options, key)) return undefined;
    const value = options[key];
    if (judgeNumericOptionValue(key, value) ?? judgeTextOptionValue(key, value) ?? judgeKeywordOptionValue(key, value)) return undefined;
    return textOfValue(value);
  }

  // The count of words a word's caption is written for, 1 where none is
  // written or the one written is refused where it is judged.
  static #captionCount(options = {}) {
    const count = options['caption-span'];
    return count === undefined || judgeNumericOptionValue('caption-span', count) ? 1 : Number(count);
  }

  // What the captions of a line say that no word can say alone, reported once
  // per build, after each element's own reports. Nothing here changes the
  // composition: every caption and count stays where it was written, and each
  // save writes it back. What is drawn is read from the words as they are
  // drawn (`line`, where a transient caption value has joined the stored
  // ones); what a save writes, from the stored words.
  //
  // A count counts words as group(i) does: a space is none, and a word that
  // draws nothing is one. A caption that is drawn nowhere for a reason of its
  // own (on a word that holds no character) is neither counted from nor a
  // caption a count can reach.
  #reportLineCaptions(line) {
    const words = BlissSVGBuilder.#wordsOf(line);
    words.forEach((word, index) => {
      const written = BlissSVGBuilder.#captionOf(word);
      const count = BlissSVGBuilder.#captionCount(word.captionOptions);
      if (written === undefined || count === 1) return;
      const reach = words.slice(index, index + count);
      if (reach.length < count) {
        this.#warnings.push({
          code: WARNING_CODES.OUT_OF_RANGE_CAPTION_SPAN,
          message: `"caption-span" counts ${count} words from the word it is written on, and the line has ${reach.length} from there, so the caption covers ${reach.length === 1 ? 'that one' : `those ${reach.length}`}.`,
          source: `caption-span=${textOfValue(word.captionOptions['caption-span'])}`,
        });
      }
      if (BlissSVGBuilder.#reachesACaption(words, index)) {
        this.#warnings.push({
          code: WARNING_CODES.MULTIPLE_CAPTIONS,
          message: `Caption option (${written}) kept and not drawn: counted over ${count} words, it reaches a word that has a caption of its own, and one word takes one caption.`,
          source: written,
        });
      }
    });
    // Words with no space between them are one word to a save, which writes
    // the caption of the first of them that has one (toString, joinedWord).
    let captioned = false;
    for (const group of this.#rawBlissObj.groups ?? []) {
      if (BlissSVGBuilder.#isRawSpaceGroup(group)) { captioned = false; continue; }
      if (!Object.hasOwn(group.options ?? {}, 'caption')) continue;
      const written = BlissSVGBuilder.#writtenCaption(group.options);
      if (captioned && written !== undefined) {
        this.#warnings.push({
          code: WARNING_CODES.MULTIPLE_CAPTIONS,
          message: `One word takes one caption, so a save leaves out "${written}": its word stands with no space after a word that has a caption, and a save writes the two as one word.`,
          source: written,
        });
      }
      captioned = true;
    }
  }

  // The words of a line as it is drawn, in order: every group but a space.
  static #wordsOf(line) {
    return (line.groups ?? []).filter((group) => !BlissSVGBuilder.#isRawSpaceGroup(group));
  }

  // The caption a drawn word wrote (#writtenCaption), or undefined: a word
  // that holds no character draws no caption, and a caption of nothing but
  // spaces is none, so no count is read from it and none reaches it.
  static #captionOf(word) {
    if (!(word.glyphs?.length > 0)) return undefined;
    const written = BlissSVGBuilder.#writtenCaption(word.captionOptions);
    if (written === undefined) return undefined;
    return withoutEndSpaces(textOfValue(word.captionOptions.caption)) === '' ? undefined : written;
  }

  // Whether the caption of the word at `index` is counted over a later word
  // that has a caption of its own. One word takes one caption, so it is then
  // reported and not drawn.
  static #reachesACaption(words, index) {
    const count = BlissSVGBuilder.#captionCount(words[index].captionOptions);
    return words.slice(index + 1, index + count).some((later) => BlissSVGBuilder.#captionOf(later) !== undefined);
  }

  // Which captions this build draws, and with what: decided once per build
  // from what each word and the picture wrote. Where they stand waits for the
  // element tree and the band the crop keeps (#placedCaptions). Null where
  // nothing is drawn.
  //
  // A caption is drawn where its value is accepted and holds more than spaces,
  // on a word that holds a character, unless it is counted over a later word
  // that has a caption of its own. The caption of the whole line needs no
  // word. Each value is the word's own, else the picture's, else the built-in
  // one, and a refused value counts as not written. The spaces at the ends of
  // a caption are neither drawn nor counted.
  //
  // `measured` is false for the pass that follows a picture too large to
  // carry: every size and offset then counts as not written, as the options
  // that size the picture do, and nothing is reported a second time. `unfit`
  // says a caption's letters cannot be written at its size at all.
  #resolveCaptions(line, measured = true) {
    const valueOf = BlissSVGBuilder.#captionValue;
    const picture = line.captionOptions;
    const numberOf = (options, key) => {
      const value = measured ? valueOf(options, key) : undefined;
      return value === undefined ? undefined : Number(value);
    };
    const pictureSize = numberOf(picture, 'caption-size') ?? CAPTION_DEFAULT_SIZE;
    const colorOf = (options, own) => {
      const written = valueOf(options, 'caption-color') ?? valueOf(picture, 'caption-color');
      return written === undefined ? (own ?? line.options?.color ?? '#000000') : escapeHtml(written);
    };
    const drawn = (options, size, color) => {
      const written = BlissSVGBuilder.#writtenCaption(options);
      const text = written === undefined ? '' : withoutEndSpaces(textOfValue(options.caption));
      if (text === '') return null;
      const layout = layoutTextRun(text, size, this.#captionEnv, CAPTION_LETTER_SPACE);
      if (measured) this.#reportMissingLetters(layout.missing, written, 'a caption');
      // Path data holds an N or an I only where a number ran past what a
      // double carries (NaN, Infinity). A run too wide for one needs no test
      // of its own: the room it asks for makes the picture's width one too.
      const unfit = layout.pieces.some((piece) => piece.kind === 'path' && /[NI]/.test(piece.d));
      return { layout, size, color, unfit };
    };

    const words = BlissSVGBuilder.#wordsOf(line).map((word, index, all) => {
      const options = word.captionOptions;
      if (BlissSVGBuilder.#captionOf(word) === undefined || BlissSVGBuilder.#reachesACaption(all, index)) return null;
      const size = numberOf(options, 'caption-size');
      const caption = drawn(options, size ?? pictureSize, colorOf(options, word.options?.color));
      // What the word wrote for where its caption stands; the rest is the
      // picture's. An offset or a backup of its own places the caption alone.
      return caption && {
        ...caption,
        placing: {
          span: BlissSVGBuilder.#captionCount(options),
          size,
          position: valueOf(options, 'caption-position'),
          offset: numberOf(options, 'caption-offset'),
          fallback: valueOf(options, 'caption-fallback'),
        },
      };
    });
    const whole = drawn(picture, pictureSize, colorOf(undefined));
    if (whole === null && words.every((word) => word === null)) return null;
    return {
      words,
      line: whole,
      unfit: [...words, whole].some((caption) => caption?.unfit === true),
      picture: {
        position: valueOf(picture, 'caption-position') ?? 'bottom',
        offset: numberOf(picture, 'caption-offset') ?? 0,
        fallback: valueOf(picture, 'caption-fallback') ?? 'push',
        size: pictureSize,
      },
    };
  }

  // Gives the line the room this build's captions need sideways: a caption
  // wider than the words it is written for moves the words after it along,
  // and one wider than the line widens the picture. The width is that of the
  // caption's ink at its size.
  #giveCaptionRooms() {
    this.#wordStretchCache = null;
    if (this.#captions === null) return;
    const { words, line } = this.#captions;
    const inkWidth = ({ layout }) => layout.inkRight - layout.inkLeft;
    this.composition.giveRooms({
      spans: words
        .map((caption, index) => caption && {
          from: index,
          to: Math.min(index + caption.placing.span, words.length) - 1,
          width: inkWidth(caption),
        })
        .filter(Boolean),
      line: line === null ? undefined : inkWidth(line),
    });
  }

  // Where each word of the line stands in the element tree, in order: the
  // stretch a caption is centred on, and the box of each of its parts. Read
  // once per build.
  #wordStretches() {
    this.#wordStretchCache ??= this.composition.snapshot().children
      .filter((group) => !group.isSpaceGroup)
      .map((group) => ({
        left: group.x,
        right: group.x + group.baseWidth,
        boxes: group.children.flatMap((glyph) => glyph.children).map((part) => part.bounds).filter(Boolean),
      }));
    return this.#wordStretchCache;
  }

  // Where this build's captions stand for the band a crop keeps: each one
  // drawn with its centre and baseline, how far the rows reach above and
  // below (null on a side that has none), and how far the ink reaches left
  // and right. Null where no caption is drawn.
  #placedCaptions(band) {
    if (this.#captions === null) return null;
    const { words, line, picture } = this.#captions;
    const stretches = this.#wordStretches();
    const placed = placeCaptions({
      band,
      ...picture,
      words: stretches.map((stretch, index) => (words[index] ? { ...stretch, caption: words[index].placing } : stretch)),
      line: this.composition.lineSpan,
      lineCaption: line !== null,
    });
    const drawn = [
      ...words.map((caption, index) => caption && { ...caption, ...placed.words[index] }).filter(Boolean),
      ...(line ? [{ ...line, ...placed.line }] : []),
    ];
    const halfInk = ({ layout }) => (layout.inkRight - layout.inkLeft) / 2;
    return {
      drawn,
      top: placed.top,
      bottom: placed.bottom,
      left: Math.min(...drawn.map((caption) => caption.centre - halfInk(caption))),
      right: Math.max(...drawn.map((caption) => caption.centre + halfInk(caption))),
    };
  }

  // Text is drawn on one line. A line break written in one is kept as written,
  // so every save writes it back, and reported once for the text it is in.
  #reportLineBreak(text, written, kind) {
    if (!LINE_BREAK_PATTERN.test(text)) return;
    this.#warnings.push({
      code: WARNING_CODES.UNSUPPORTED_LINE_BREAK,
      message: `A line break in ${kind} is kept as written and drawn as a space: text is drawn on one line.`,
      source: written,
    });
  }

  // A letter that nothing here can draw is drawn as an empty box. Reported
  // once for the text it is in, each such letter named once.
  #reportMissingLetters(missing, written, kind) {
    if (missing.length === 0) return;
    const letters = missing.map((letter) => `"${letter}"`).join(', ');
    this.#warnings.push({
      code: WARNING_CODES.MISSING_LETTER_SHAPES,
      message: `No letter shape for ${letters} in ${kind}: each is drawn as an empty box.`,
      source: written,
    });
  }

  // Takes an element background's keys out of one element's authored options,
  // where its <g> would emit each as an unknown attribute, and returns the
  // usable ones shaped as the layer attributes are (`{ target: { attribute:
  // value } }`), for every background inside the element; null when it wrote
  // none. A key whose name is refused goes nowhere: the name loop has reported
  // it, and the authoring tree still holds it, so it is saved and reported
  // again on reload, as the same key after `||` is.
  static #takeBackgroundKeys(authored) {
    let keys = null;
    for (const [key, value] of Object.entries(authored)) {
      if (!isElementLayerKey(key)) continue;
      delete authored[key];
      if (layerKeyNameRefusal(key)) continue;
      const { layer, attribute } = parseLayerAttributeKey(key);
      ((keys ??= {})[layer] ??= {})[attribute] = value;
    }
    return keys;
  }

  #rawBlissObj; // Stored for toJSON() round-trip

  constructor(input, options = {}) {
    assertOptsArg('BlissSVGBuilder', options);

    // Allow empty constructor for building from scratch
    if (input === undefined || input === '') {
      input = '';
    } else if (typeof input !== 'string' && !isRecord(input)) {
      throw new Error('Input must be a DSL string or a plain object from toJSON()');
    }

    // Accept both string (DSL) and object (from toJSON()) input. A wrong shape
    // the reader leaves out is reported down `_parseWarnings`, the channel
    // that survives a rebuild, since the rebuilt tree keeps no trace of it.
    const shapeWarnings = [];
    const blissObj = (typeof input === 'string')
      ? BlissParser.parse(input)
      : readComposition(input, (warning) => shapeWarnings.push(warning));
    if (shapeWarnings.length > 0) (blissObj._parseWarnings ??= []).push(...shapeWarnings);

    // A composition object stores an options bag exactly as it was given, so
    // this is where it meets the admission stage. Done HERE, on the copy and
    // before anything else reads the tree, so every gate, emitter and
    // serializer downstream sees the one spelling a bracket and the options
    // argument already store, and holds only values that can be saved again.
    //
    // The reports ride `_parseWarnings`, the channel that survives a rebuild.
    // That is not cosmetic here: a refused value is DROPPED, so it leaves no
    // trace in the rebuilt tree, and a report regenerated from the tree would
    // vanish on the first mutation. It is also the honest channel for this
    // route, since the bag arrived with the composition rather than through a
    // later call.
    //
    // Before `expandParts`, so only the bags the CALLER wrote are touched: a
    // definition's own defaults are admitted where they are declared, and
    // walking them again would put this task's blame on a bag it never read.
    if (typeof input !== 'string') {
      BlissSVGBuilder.#admitAuthoredBags(
        blissObj,
        'global',
        (warning) => (blissObj._parseWarnings ??= []).push(warning),
      );
    }

    // For object input (from toJSON), re-expand any parts that were stripped.
    // A definition's code string is read as the DSL reads it, so a key misplaced
    // in one of its brackets is reported down the same channel, for the same
    // reason: it is dropped, and the rebuilt tree keeps no trace of it. The
    // part codes the caller wrote are read first (#normalizeAuthoredPartCodes).
    if (typeof input !== 'string') {
      BlissSVGBuilder.#normalizeAuthoredPartCodes(blissObj.groups);
      BlissParser.expandParts(blissObj, (warning) => (blissObj._parseWarnings ??= []).push(warning));
    }

    // Reverse toJSON() normalization: codeName → internal field names
    if (typeof input !== 'string' && blissObj.groups) {
      BlissSVGBuilder.#normalizeGlyphCodes(blissObj.groups);
      BlissSVGBuilder.#normalizePartlessGlyphs(blissObj.groups);
    }

    // A `wordIndicators` overlay from object input (persisted toJSON, or hand-
    // authored) must pass the same "a `;;` code must BE an indicator" rule as the
    // DSL and API, so all three input surfaces agree. Older/hand-authored data can
    // carry a non-indicator overlay code; validate + drop it here via the shared
    // resolver, routing warnings through `_parseWarnings` like the parser (they
    // surface in `warnings` and are stripped from `toJSON()`).
    if (typeof input !== 'string' && blissObj.groups) {
      for (const group of blissObj.groups) {
        if (!group.wordIndicators) continue;
        const { codes = [], stripSemantic = false } = group.wordIndicators;
        const overlay = resolveWordIndicatorOverlay(codes, stripSemantic, blissElementDefinitions, ({ code: badCode, reason }) => {
          (blissObj._parseWarnings ??= []).push(reason === 'word-structure'
            ? {
                // A `/` hidden behind a coordinate
                // suffix serialized to a string the DSL re-parses as word
                // structure; the DSL/API surfaces reject it, so object input must too.
                code: WARNING_CODES.MALFORMED_WORD_INDICATOR,
                message: `Word-level indicator "${badCode}" contains a character separator (a top-level /), which a word-level indicator cannot hold; it is ignored.`,
                source: badCode,
              }
            : reason === 'non-indicator'
              ? {
                  code: WARNING_CODES.NON_INDICATOR_AS_WORD_INDICATOR,
                  message: `Word-level indicator "${badCode}" is not an indicator; it is ignored. A ;; code must be an indicator (e.g. B81).`,
                  source: badCode,
                }
              : {
                  code: WARNING_CODES.UNKNOWN_CODE,
                  message: `Word-level indicator "${badCode}" is not a known code; it is ignored.`,
                  source: badCode,
                });
        }, ({ bracket, code: keptCode, source }) => {
          (blissObj._parseWarnings ??= []).push({
            code: WARNING_CODES.MISPLACED_CHARACTER_OPTION,
            message: `Character option (${bracket}) ignored on the word indicator "${keptCode}": a ;; code has no character to style. Use ${bracket}>${keptCode} to style the indicator part.`,
            source,
          });
        });
        if (overlay) group.wordIndicators = overlay;
        else delete group.wordIndicators;
      }
    }

    // A composition always carries an options bag, empty or not, where the
    // three inner levels carry one only once something is in it, so the root's
    // is written here whatever the layers below add: a plain copy, which is
    // what every reader downstream has always been handed.
    blissObj.options = { ...(blissObj.options ?? {}) };

    // Two bags with a defined precedence between them, so each is watched on
    // its own: one option written once in `defaults` and once in `overrides`
    // is a layering, not a collision. Their reports ride `_parseWarnings`, as
    // the composition's own do.
    BlissSVGBuilder.#layerOptions(
      blissObj,
      options,
      { level: 'global', notation: 'setter' },
      (warning) => (blissObj._parseWarnings ??= []).push(warning),
    );

    // Flag word-as-part references (e.g. H;TW where TW = B291/B291) with
    // error so BlissElement emits a WORD_AS_PART warning instead of rendering.
    BlissSVGBuilder.#flagWordParts(blissObj);

    // Stored as it stands: it is the builder's own already (a parse, or the copy
    // made of a composition object), and nothing processes it after this, since
    // every rebuild renders from a clone of its own. A second clone here would
    // meet a function the copy kept for its judge before the judge runs: a
    // position is judged at the first rebuild.
    this.#rawBlissObj = blissObj;

    this.#rebuild();

    this.#mutationCtx = {
      getRaw: () => this.#rawBlissObj,
      rebuild: () => this.#rebuild(),
      parse: (code) => {
        const parsed = BlissParser.parse(code);
        BlissSVGBuilder.#flagWordParts(parsed);
        return parsed;
      },
      toRaw: (obj, scope) => BlissSVGBuilder.#toRaw(obj, (warning) => this.#mutationWarnings.push(warning), scope),
      layerOptions: (node, opts, scope) =>
        BlissSVGBuilder.#layerOptions(node, opts, scope, (warning) => this.#mutationWarnings.push(warning)),
      isRawSpaceGroup: (g) => BlissSVGBuilder.#isRawSpaceGroup(g),
      makeSpaceGroup: () => BlissSVGBuilder.#makeSpaceGroup(),
      removeGlyphGroup: (obj, gi) => this.#removeGlyphGroup(obj, gi),
      getSnapshot: () => this.snapshot(),
      getGeneration: () => this.#generation,
      getDefinitions: () => blissElementDefinitions,
      addMutationWarning: (warning) => this.#mutationWarnings.push(warning),
      clearOwnOptions: (node, level, character) => BlissSVGBuilder.#clearOwnOptions(node, level, character),
      ownLookAt: (node, level, character) => BlissSVGBuilder.#ownLookAt(node, level, character),
      drawnKey: (node) => BlissSVGBuilder.#drawnKey(node),
      overlayHeadIndex: (glyphs) => resolveOverlayHeadIndex(glyphs),
    };
  }

  // Resolve opts: accepts { defaults, overrides } or flat options (treated as overrides).
  static #resolveOpts(opts) {
    if (!opts) return { defaults: undefined, overrides: undefined };
    if ('defaults' in opts || 'overrides' in opts) {
      return { defaults: opts.defaults, overrides: opts.overrides };
    }
    return { defaults: undefined, overrides: opts };
  }

  // The one merge for every JavaScript options layer: the constructor's
  // options argument, the opts of the builder's group methods, and an
  // element's `setOptions` and the opts of its adding and replacing methods.
  // Defaults (lowest) < the element's own options < overrides (highest). An
  // `opts` that resolves to no keys writes nothing, so no empty bag is stamped
  // where none was, which would be toJSON noise.
  //
  // A position and a kerning value need more than the spread, because the
  // element keeps them where the spread cannot see: a written `[x=5]` or
  // `C8:2,3` is promoted onto the node's own `x`/`y` field, and a kerned
  // character holds its value under the camelCase key while this channel
  // writes the kebab one. So each is read as a whole channel:
  //
  // - An override REPLACES the element's own value, so the channel it fills is
  //   cleared first. Otherwise the promotion pass reads the leftover as a
  //   second authored value, and re-setting `{x: 7}` would report the 5 it
  //   replaced as a competing coordinate that was never written.
  // - A default fills only a channel the element leaves empty, and is dropped
  //   in silence otherwise, the layering a default colour gets from the spread:
  //   a position axis by axis, and kerning as one channel whichever key holds
  //   it, since a character takes one kerning value. An override in the same
  //   call fills the channel too.
  //
  // Two values written in ONE layer still compete, and still warn, because both
  // arrive in the same object. Every key has been through the admission stage
  // before this reads it, so a refused key never reaches a channel.
  static #layerOptions(node, opts, scope, warn) {
    const { defaults, overrides } = BlissSVGBuilder.#resolveOpts(opts);
    if (!defaults && !overrides) return;
    const rawDefaults = defaults ? BlissSVGBuilder.#toRaw(defaults, warn, scope) : {};
    const rawOverrides = overrides ? BlissSVGBuilder.#toRaw(overrides, warn, scope) : {};
    // The bag's half of a position needs nothing here: it is stored under the
    // same `x`/`y` key as both layers, so the spread already orders it.
    for (const axis of ['x', 'y']) {
      if (node[axis] !== undefined) delete rawDefaults[axis];
      if (Object.hasOwn(rawOverrides, axis)) delete node[axis];
    }
    const isKerning = (key) => Object.hasOwn(KERNING_OPTION_KEYS, key);
    const overrideKerns = Object.keys(rawOverrides).some(isKerning);
    if (overrideKerns || Object.keys(node.options ?? {}).some(isKerning)) {
      for (const key of Object.keys(rawDefaults).filter(isKerning)) delete rawDefaults[key];
    }
    if (overrideKerns && node.options) {
      for (const key of Object.keys(node.options).filter(isKerning)) delete node.options[key];
    }
    const merged = { ...rawDefaults, ...(node.options ?? {}), ...rawOverrides };
    if (Object.keys(merged).length > 0) node.options = merged;
  }

  // Every options bag inside a composition object, admitted in place. The whole
  // tree is walked rather than the root alone because a bag can sit at any of
  // five levels and each one is a bag the caller wrote: a document-level row
  // passes with the other four still verbatim.
  //
  // A hand-authored transient bag is walked too. `setTransientOptions` admits
  // its own bag, so a composition object is the only way an unadmitted key
  // reaches that channel, and it merges into the node's options before the
  // options pass runs.
  //
  // The level each bag is judged at comes from the array its node was found
  // in, the way a bracket's comes from where it was written. A part's own
  // `parts` are parts too, at any depth. A list written at another level is a
  // field of your own, which nothing judges, so only the level's own is walked.
  //
  // A key written beside an element is the same name as the key in its
  // options (that field is where an element's identity is kept), so it is
  // judged the same way and kept as its text; refused, it is removed, and the
  // element gets a key of its own. Written bare (`true`), it names nothing, as
  // in the options, and is refused here, once: this field is the element's
  // key itself, where a bare key could not wait in a bag to be refused later.
  static #admitAuthoredBags(node, level, warn) {
    for (const [bag, transient] of [['options', false], ['transientOptions', true]]) {
      if (node[bag]) {
        node[bag] = BlissSVGBuilder.#admitAuthoredBag(node[bag], warn, { level, notation: 'object', transient });
      }
    }
    if (Object.hasOwn(node, 'key')) {
      const admitted = BlissSVGBuilder.#admitAuthoredBag({ key: node.key }, warn, { level, notation: 'object' });
      if (admitted.key === true) {
        warn(bareElementKeyRefusal());
        delete admitted.key;
      }
      if (Object.hasOwn(admitted, 'key')) node.key = textOfValue(admitted.key);
      else delete node.key;
    }
    const [children, childLevel] = ELEMENT_LIST[level];
    for (const child of node[children] ?? []) BlissSVGBuilder.#admitAuthoredBags(child, childLevel, warn);
  }

  // One bag, admitted on its own so two bags each holding one spelling stay a
  // layering rather than a collision.
  //
  // The admitted value keeps the TYPE the caller authored, which is what this
  // channel does differently from `#toRaw`: a number stays a number here and
  // becomes text there, so a composition object round-trips through `toJSON()`
  // deep-equal. What the two channels no longer differ on is which values get
  // in at all; that moved into the shared stage.
  //
  // The two kerning names are resolved here like any other curated option, even
  // though this is the one channel where such a key may be the PARSER's rather
  // than the author's: `toJSON()` stores a kerned character as `relativeKerning`.
  // Measured, resolving it costs nothing, because the kerning resolver reads
  // either spelling and the name is promoted back on the way out, so a round
  // trip is byte-identical and `toJSON()` deep-equal either way.
  //
  // The bag has no prototype, as a bracket's has none: a key can spell
  // `__proto__` (`JSON.parse` writes one as readily as any other), and on a
  // plain object that assignment is swallowed instead of stored, so the key
  // would vanish without the report its name earns everywhere else.
  static #admitAuthoredBag(bag, warn, scope) {
    const admitted = Object.create(null);
    for (const [key, value] of admitOptions(Object.entries(bag), warn, scope)) admitted[key] = value;
    return admitted;
  }

  // The JavaScript channels: the constructor's options argument, the handle
  // setters and `setTransientOptions`. Each value becomes the TEXT a bracket
  // would have carried, which is what this channel does differently from a
  // composition object; which values get in at all is the shared stage's call
  // and no longer this one's.
  //
  // `warn` is optional, and every caller that has a warnings route passes one:
  // the constructor sends its reports down `_parseWarnings`, so they survive a
  // rebuild exactly as a bracket's do, and the mutation surfaces send theirs to
  // the mutation log, which is where a one-time loss belongs. Both channels
  // survive a rebuild, which a refused value's report has to: it is dropped, so
  // nothing in the rebuilt composition records it.
  //
  // Every value the stage admits has a text form, since it refuses or drops
  // every other, so what is left for this channel to decide is only what the
  // bag stores: a boolean stays a boolean, which a switch reads by identity, and
  // any other value becomes its text.
  //
  // `scope` is where the caller is writing, which only the caller knows: the
  // document for the options argument, the new or the addressed element for
  // the setters, and the transient channel for `setTransientOptions`.
  //
  // No prototype, for the reason `#admitAuthoredBag` gives.
  static #toRaw(obj, warn, scope) {
    const raw = Object.create(null);
    for (const [key, value] of admitOptions(Object.entries(obj), warn, scope)) {
      raw[key] = typeof value === 'boolean' ? value : textOfValue(value);
    }
    return raw;
  }

  // Assigns stable keys in #rawBlissObj: to groups (//), glyphs (/), and parts
  // (;) at every depth, a definition's own parts inside a part included, since
  // a handle reaches those too (`part(0).part(0)`) and its key has to survive
  // a rebuild like any other.
  // Called before structuredClone so keys persist across rebuilds.
  static #assignKeys(rawObj) {
    const keyParts = (parts) => {
      for (const part of parts ?? []) {
        if (!part.key) part.key = generateKey();
        keyParts(part.parts);
      }
    };
    if (!rawObj.key) rawObj.key = generateKey();
    if (rawObj.groups) {
      for (const group of rawObj.groups) {
        if (!group.key) group.key = generateKey();
        if (group.glyphs) {
          for (const glyph of group.glyphs) {
            if (!glyph.key) glyph.key = generateKey();
            keyParts(glyph.parts);
          }
        }
      }
    }
  }

  // Space-invariant normalization: a
  // structural mutation (replaceGlyph/removeGlyph/replacePart/detach/
  // addGlyph-on-empty/insertGlyph), an alias expanding an in-word space, or
  // hand-authored object input can leave space state the DSL cannot express —
  // an overlay/designation on a space that '//' serialization eats, or a bare
  // space glyph INSIDE a word whose serialized token the parser re-splits
  // into separate groups (so toString diverges from toJSON and the reparse
  // renders differently, silently). Enforced HERE, the one chokepoint every
  // mutation route and input surface passes through (parse and the indicator
  // API already gate their own ingestion):
  //  1. A non-head marker (a space glyph or the ZSA anchor) never carries a
  //     designation (deleted silently, matching the structural `^` drops in
  //     splitAt/mergeWithNext). Likewise a glyph serialization omits entirely
  //     (empty parts, no codeName, no options that would re-emit it as an
  //     options-only token): its designation has no serialized form, so it
  //     dies with the glyph's content (the rule detach follows, enforced here
  //     for hand-authored object input).
  //  2. An all-non-head-marker word never carries a `;;` overlay (dropped
  //     LOUDLY, matching mergeWithNext's DROPPED_WORD_INDICATOR, since data
  //     loss must be visible). The deletion makes the sweep warn once, not per
  //     rebuild. An EMPTY group keeps its overlay (the pure-state-op
  //     contract; isNonHeadMarkerGroup is false).
  //  3. A bare space glyph never lives inside a word: the word is split at
  //     its space runs into real space groups, a canonicalization (glyph
  //     nodes move; the first word run keeps the group node and options;
  //     later word runs get an options copy, splitAt parity, and keep their
  //     own designations, which round-trip per word). The overlay follows
  //     splitAt's rule: kept on the first word run while the character it is
  //     drawn on is there, else dropped LOUDLY (DROPPED_WORD_INDICATOR); every
  //     other case is silent. A fail-flagged group is exempt (terminal;
  //     splitting it would duplicate its errorSource replay). A multi-part
  //     glyph merely LED by a space-code part (`ZSA;B291`) is not a space
  //     glyph and is never touched.
  //  4. Adjacent space groups merge (a reparse groups consecutive space
  //     tokens into ONE group, so separate neighbors could not round-trip).
  #normalizeSpaceInvariant() {
    const groups = this.#rawBlissObj.groups ?? [];
    for (const group of groups) {
      for (const glyph of group.glyphs ?? []) {
        if (glyph.isHeadGlyph === true && BlissSVGBuilder.#isNonHeadMarkerNode(glyph)) {
          delete glyph.isHeadGlyph;
        }
        if (designationIsUnwritten(glyph)) delete glyph.isHeadGlyph;
      }
      if (group.wordIndicators && !group.errorCode && BlissSVGBuilder.#isNonHeadMarkerGroup(group)) {
        const { codes = [], stripSemantic } = group.wordIndicators;
        const dropped = ';;' + (stripSemantic ? '!' : '') + codes.join(';');
        delete group.wordIndicators;
        this.#mutationWarnings.push({
          code: WARNING_CODES.DROPPED_WORD_INDICATOR,
          message: `A space or anchor cannot carry a word indicator, so the word-level indicator overlay (${dropped}) was dropped.`,
          source: dropped,
        });
      }
    }
    const createdSpaceGroups = [];
    const movedSpaceGlyphs = [];
    // A TSP/QSP space is a pure word-separator: a coordinate (`:x,y`) or an
    // option (`[opts]` at any scope) on one cannot position or style whitespace,
    // so it is dropped with a MISPLACED_SPACE_DECORATION warning and the space
    // keeps its identity. ZSA is content (a positionable inkless shape) and is
    // exempt: the strip targets only #isSpaceGlyphNode (= {TSP, QSP}). A stripped
    // glyph joins movedSpaceGlyphs so the _differsFromDefault re-flag below keeps
    // a bared QSP serializing as `QSP`, not the default `//`. Kerning written as
    // an option is dropped here like any other (a marker never reaches a space:
    // the parser reports it); only the runtime key is spared.
    const warnSpaceDrop = (kind, source) => this.#mutationWarnings.push({
      code: WARNING_CODES.MISPLACED_SPACE_DECORATION,
      message: `A space cannot carry ${kind === 'coordinate' ? 'a coordinate' : 'an option'}, so "${source}" was dropped.`,
      source,
    });
    for (const group of groups) {
      if (group.errorCode || !group.glyphs?.length) continue;
      const pureSpace = BlissSVGBuilder.#isRawSpaceGroup(group);
      let groupStripped = false;
      if (pureSpace) {
        const repr = BlissSVGBuilder.#dropSpaceDecorations(group);
        if (repr) {
          warnSpaceDrop('option', repr);
          groupStripped = true;
        }
      }
      for (const glyph of group.glyphs) {
        if (!BlissSVGBuilder.#isSpaceGlyphNode(glyph)) continue;
        let touched = groupStripped;
        const glyphRepr = BlissSVGBuilder.#dropSpaceDecorations(glyph);
        if (glyphRepr) {
          warnSpaceDrop('option', glyphRepr);
          touched = true;
        }
        const part = glyph.parts[0];
        const partEntries = BlissSVGBuilder.#dropSpaceOptionEntries(part.options);
        if (partEntries.length) {
          if (Object.keys(part.options).length === 0) delete part.options;
          warnSpaceDrop('option', `[${partEntries.join(';')}]`);
          touched = true;
        }
        if (part.x !== undefined || part.y !== undefined) {
          // Presence, not value: a written `0` is a position the author stated,
          // so it is dropped here like any other and is reported like any
          // other. Asking whether the value was non-zero instead let `QSP:0,0`
          // lose a written position in silence. A form that writes neither axis
          // (`QSP:,`) never reaches here, so there is nothing to report.
          const source = BlissSVGBuilder.#positionSuffix(part.x, part.y);
          delete part.x;
          delete part.y;
          warnSpaceDrop('coordinate', source);
          touched = true;
        }
        // Re-flag for identity even when nothing survived to strip: a space that
        // arrived carrying a global-only option key (`[grid]|QSP`) is stripped by
        // the parser first (as MISPLACED_GLOBAL_OPTION), which leaves the QSP bared
        // but UNflagged, so it would serialize to the default `//` and lose its
        // quarter-space identity. Re-flag only a currently-UNflagged pure-space
        // glyph (set-only via the loop below): an already-flagged space is left
        // untouched, so a correctly parsed space never gets its flag cleared.
        if (touched || (pureSpace && !part._differsFromDefault)) movedSpaceGlyphs.push(glyph);
      }
    }
    // Pass 3: split mixed words at their space runs.
    for (let i = 0; i < groups.length; i++) {
      const group = groups[i];
      if (group.errorCode || !group.glyphs?.length) continue;
      if (!group.glyphs.some(g => BlissSVGBuilder.#isSpaceGlyphNode(g))) continue;
      if (BlissSVGBuilder.#isRawSpaceGroup(group)) continue;
      const runs = [];
      for (const glyph of group.glyphs) {
        const isSpace = BlissSVGBuilder.#isSpaceGlyphNode(glyph);
        const last = runs[runs.length - 1];
        if (last && last.isSpace === isSpace) last.glyphs.push(glyph);
        else runs.push({ isSpace, glyphs: [glyph] });
      }
      // The word-level overlay stays with the first word run only while the
      // character it is drawn on does, as a word's splitAt() keeps it: a
      // space before that character drops it, loudly, rather than drawing it
      // on another character. The character is found among the word's own
      // characters, the spaces aside, so it is the one the word drew the
      // overlay on before the space came in. An overlay with no character to
      // sit on (-1) has none to lose, and stays.
      if (group.wordIndicators) {
        const characters = group.glyphs.filter(g => !BlissSVGBuilder.#isSpaceGlyphNode(g));
        const headIndex = resolveOverlayHeadIndex(characters);
        const keeperRun = runs.find(run => !run.isSpace);
        if (headIndex !== -1 && !keeperRun.glyphs.includes(characters[headIndex])) {
          const { codes = [], stripSemantic } = group.wordIndicators;
          const dropped = ';;' + (stripSemantic ? '!' : '') + codes.join(';');
          delete group.wordIndicators;
          this.#mutationWarnings.push({
            code: WARNING_CODES.DROPPED_WORD_INDICATOR,
            message: `A space inside the word split it, which dropped the word's word-level indicator overlay (${dropped}). The character it was drawn on went to a later word.`,
            source: dropped,
          });
        }
      }
      let keeperAssigned = false;
      const replacement = runs.map((run) => {
        if (run.isSpace) {
          const spaceGroup = { glyphs: run.glyphs };
          createdSpaceGroups.push(spaceGroup);
          movedSpaceGlyphs.push(...run.glyphs);
          return spaceGroup;
        }
        if (!keeperAssigned) {
          keeperAssigned = true;
          group.glyphs = run.glyphs;
          return group;
        }
        const wordGroup = { glyphs: run.glyphs };
        if (group.options) wordGroup.options = { ...group.options };
        // A transient option follows its word here for the same reason its
        // serializing twin does: the split produces several words where the
        // author wrote one, and both channels describe that same word.
        if (group.transientOptions) wordGroup.transientOptions = { ...group.transientOptions };
        return wordGroup;
      });
      groups.splice(i, 1, ...replacement);
      i += replacement.length - 1;
    }
    // Merge a CREATED space group into an adjacent space group (the native
    // node survives, keeping its key): '//' serialization counts N spaces as
    // N+1 slashes, so two separate neighbors would concatenate into a slash
    // run the reparse reads as one bigger group. Only normalization-created
    // groups merge — space groups the raw element API placed deliberately are
    // its documented "no automatic space management" business (GH #19 owns
    // reparse-side re-collapse).
    if (createdSpaceGroups.length > 0) {
      const created = new Set(createdSpaceGroups);
      for (let i = groups.length - 1; i > 0; i--) {
        const right = groups[i];
        const left = groups[i - 1];
        if (!created.has(right) && !created.has(left)) continue;
        if (right.errorCode || left.errorCode) continue;
        if (!BlissSVGBuilder.#isRawSpaceGroup(right) || !BlissSVGBuilder.#isRawSpaceGroup(left)) continue;
        if (created.has(left) && !created.has(right)) {
          right.glyphs.unshift(...left.glyphs);
          groups.splice(i - 1, 1);
        } else {
          left.glyphs.push(...right.glyphs);
          groups.splice(i, 1);
        }
      }
    }
    // Flag the moved space parts against their position's default space code
    // (mirrors the parser's step-4 SP/QSP resolution): the serializer emits
    // '//' only for the default, so an explicit QSP must carry
    // _differsFromDefault or its identity (and width) would be lost. Both a
    // Pass-3 split and the decoration strip above feed movedSpaceGlyphs; a bared
    // QSP whose coordinate suppressed its parse-time flag is re-flagged here.
    // A space an API edit inserted (#makeSpaceGroup) is set to the default
    // first, as the parser sets a `//` to it.
    // ZSA is content and never a moved space glyph, so it never reaches this path.
    if (movedSpaceGlyphs.length > 0) {
      const moved = new Set(movedSpaceGlyphs);
      for (let i = 0; i < groups.length; i++) {
        const group = groups[i];
        if (!group.glyphs?.some(g => moved.has(g))) continue;
        const defaultCode = BlissSVGBuilder.#defaultSpaceAt(groups, i);
        for (const glyph of group.glyphs) {
          if (!moved.has(glyph)) continue;
          const part = glyph.parts[0];
          if (part._fromSP) part.codeName = defaultCode;
          delete part._fromSP;
          if (part.codeName !== defaultCode) part._differsFromDefault = true;
          else delete part._differsFromDefault;
        }
      }
    }
  }

  // The space a `//` at groups[index] reads back as: the default before the
  // word a reload reads after it, every group up to the next space group
  // (the string writes groups with no space between them as one word), less
  // the glyphs it writes as nothing.
  static #defaultSpaceAt(groups, index) {
    const word = [];
    for (let i = index + 1; i < groups.length && !BlissSVGBuilder.#isRawSpaceGroup(groups[i]); i++) {
      word.push(...(groups[i].glyphs ?? []).filter((glyph) => !glyphIsUnwritten(glyph)));
    }
    return BlissSVGBuilder.#defaultSpaceBefore(word);
  }

  // The default word space before a word as a string writes it: the word read
  // back through the parser, judged as the parser judges the word after a
  // `//`.
  static #defaultSpaceBeforeWritten(text) {
    return BlissSVGBuilder.#defaultSpaceBefore(BlissParser.parse(text).groups[0].glyphs);
  }

  // The default word space before a word, as the parser resolves `//`: the
  // tighter QSP where every character of it pulls in the word space (a
  // punctuation mark), else TSP.
  static #defaultSpaceBefore(word) {
    return word.length > 0 && word.every(pullsInWordSpace) ? 'QSP' : 'TSP';
  }

  // Space-as-part invariant: a space (TSP/QSP, and
  // the transient default-space SP that `//` expands to) is a word-level
  // separator, never a `;`-part — a space cannot stay a character inside a
  // word (#normalizeSpaceInvariant Pass 3 splits it out) and cannot carry a
  // decoration, so a space in a part slot is the same misplacement one level
  // down. The space part is dropped LOUDLY (MISPLACED_SPACE) from render
  // and serialization while the character still renders; a coordinate or
  // option on it dies with the part (a positionable inkless blank is ZSA's
  // job — ZSA is content and is exempt). SP is barred via a LOCAL check only:
  // it is never added to the {TSP,QSP} classifier (isSpaceGlyph), which drives
  // space-run coalescing, navigation, and counting.
  // A single-part REAL-space glyph (TSP/QSP) IS the space itself and is
  // untouched; a lone transient SP (not a real space glyph, so a mutation can
  // strand it as a lone character part) instead drops to an empty glyph rather
  // than re-emitting bare and reparsing as a word separator. A
  // fail-flagged word re-emits verbatim (replay fidelity) and an atomic
  // compound-indicator glyph's anatomy is definition-owned, so both are
  // skipped, mirroring #normalizeIndicatorInvariant. define() already rejects
  // a glyph definition referencing a space, so the isIndicator skip only
  // matters for hand-authored object input. Uncertainty exemption (the
  // indicator invariant's exemption 2, one rule over): when the non-space
  // remainder holds no definition-known part (only an unknown code like `ZZ9`,
  // whose nature is uncertain), the drop is skipped, applied uniformly to
  // TSP/QSP/SP; the character already fail-renders and the unknown-code warning
  // is the visibility. An all-space list still drops (the empty glyph is inert
  // pure state). Runs FIRST among the
  // rebuild normalizers: before #normalizeSpaceInvariant so an emptied glyph
  // gets its head-designation cleanup, and before
  // #normalizeIndicatorInvariant so a space is never a content witness that
  // convicts a trailing indicator (`B86;QSP` keeps B86).
  #normalizeSpacePartInvariant() {
    for (const group of this.#rawBlissObj.groups ?? []) {
      if (group.errorCode) continue;
      for (const glyph of group.glyphs ?? []) {
        if (glyph.isIndicator === true) continue;
        const parts = glyph.parts;
        if (!Array.isArray(parts) || parts.length === 0) continue;
        // A lone REAL-space glyph (TSP/QSP) IS the space itself and is
        // untouched; a lone transient SP is processed (it drops to an empty
        // glyph below) instead of surviving to re-emit bare. A lone non-space
        // part has no misplaced space and falls through the loop as a no-op.
        if (parts.length === 1 && isSpaceGlyph(parts[0]?.codeName)) continue;
        const misplaced = [];
        let remainderCount = 0;
        let knownRemainder = false;
        for (let i = 0; i < parts.length; i++) {
          const p = parts[i];
          // SP is barred here via a local check but never added to isSpaceGlyph:
          // that classifier holds exactly the two space glyphs, TSP and QSP.
          if (p.codeName === 'SP' || isSpaceGlyph(p.codeName)) {
            misplaced.push(i);
            continue;
          }
          remainderCount++;
          if (!p.error && ((p.codeName && blissElementDefinitions[p.codeName]) || p.parts?.length > 0)) {
            knownRemainder = true;
          }
        }
        if (misplaced.length === 0) continue;
        if (remainderCount > 0 && !knownRemainder) continue;
        for (const i of misplaced) {
          const p = parts[i];
          const source = BlissSVGBuilder.#writtenTextOf(p);
          this.#mutationWarnings.push({
            code: WARNING_CODES.MISPLACED_SPACE,
            message: `A space is a word separator, not a character part, so "${source}" was dropped.`,
            source,
          });
        }
        for (let k = misplaced.length - 1; k >= 0; k--) {
          parts.splice(misplaced[k], 1);
        }
      }
    }
  }

  // Indicator-sequence invariant: an indicator part is only
  // meaningful inside the maximal trailing indicator run of its glyph's part
  // list (the character's indicator row: BASE;INDICATOR). An indicator that
  // precedes default-positioned known content is a misplaced decoration:
  // dropped LOUDLY (MISPLACED_INDICATOR_PART) from render and serialization,
  // the warn+drop model of MISPLACED_HEAD_MARKER and
  // MISPLACED_SPACE_DECORATION, while the character still renders. Three
  // deliberate exemptions:
  //  1. Content the author explicitly positioned does not convict a preceding
  //     indicator: a compound indicator's decomposed serialization
  //     (`B86;SDOT:3,4`) is hand-placed anatomy and must round-trip
  //     (composition portability). "Explicitly positioned" asks whether an
  //     axis was WRITTEN, not whether its value is non-zero, so `:0,0`, `:0,`,
  //     `:,0` and `:0` carry the exemption too: serialization keeps a written
  //     axis whatever its value, so the exemption survives a round-trip. A
  //     part that wrote no axis at all (`C8`, `C8:,`) is still a witness.
  //  2. A part whose nature is uncertain (unknown code awaiting a definition,
  //     or a malformed error node) is no witness: the character already
  //     fail-renders, and dropping on uncertainty would destroy input the
  //     unknown-code retention contract keeps.
  //  3. A compound-indicator glyph (glyph-level isIndicator) is an atomic
  //     unit whose internal anatomy is definition-owned.
  // Enforced here, the chokepoint every input surface and mutation route
  // passes through (see #normalizeSpaceInvariant above for the rationale).
  #normalizeIndicatorInvariant() {
    for (const group of this.#rawBlissObj.groups ?? []) {
      if (group.errorCode) continue;
      for (const glyph of group.glyphs ?? []) {
        if (glyph.isIndicator === true) continue;
        const parts = glyph.parts;
        if (!Array.isArray(parts) || parts.length < 2) continue;
        let lastWitness = -1;
        for (let i = parts.length - 1; i >= 1 && lastWitness === -1; i--) {
          const p = parts[i];
          if (p.isIndicator === true || p.error) continue;
          if (p.x !== undefined || p.y !== undefined) continue;
          if ((p.codeName && blissElementDefinitions[p.codeName]) || p.parts?.length > 0) {
            lastWitness = i;
          }
        }
        if (lastWitness === -1) continue;
        const misplaced = [];
        for (let i = 0; i < lastWitness; i++) {
          if (parts[i].isIndicator === true) misplaced.push(i);
        }
        for (const i of misplaced) {
          const p = parts[i];
          const source = BlissSVGBuilder.#writtenTextOf(p);
          this.#mutationWarnings.push({
            code: WARNING_CODES.MISPLACED_INDICATOR_PART,
            message: `An indicator can only follow its base parts at the end of a character (BASE;INDICATOR), so "${source}" was dropped.`,
            source,
          });
        }
        for (let k = misplaced.length - 1; k >= 0; k--) {
          parts.splice(misplaced[k], 1);
        }
      }
    }
  }

  // Gates the transient channel on the AUTHORING structure, so both surfaces
  // that can fill it (the setters and constructor object input) meet one rule
  // at one site, and so an offending key is dropped once rather than re-judged
  // on every rebuild. Three refusals, each of a plausible-looking key that
  // would otherwise sit in the bag and change nothing:
  //
  //   - a key the library consumes before the render copy is taken, which a
  //     transient spelling could never reach (TRANSIENT_REFUSED_OPTION_KEYS);
  //   - a bare name that is not a legal attribute name, including `on*`
  //     handlers. The render path refuses one too, on every rebuild; this
  //     check reports it once and drops it. A target-prefixed key is left to
  //     the options pass and the root split, which judge its target before
  //     its attribute, so `--x` reports UNKNOWN_LAYER here as it does in a
  //     bracket. That report is re-derived on every rebuild, like any other
  //     kept name refusal, and the key stays in a bag no save reads;
  //   - anything at all on a TSP/QSP space, which has no ink to decorate. That
  //     mirrors the space rule for ordinary options exactly, including its code.
  //
  // Warnings go to the one-time channel, like the space rule's own, because the
  // offending key is deleted here: a per-rebuild channel would report it once
  // and then forget it ever happened.
  #normalizeTransientInvariant() {
    const drop = (bag, keys, code, message) => {
      for (const key of keys) delete bag[key];
      this.#mutationWarnings.push({ code, message: message(keys), source: keys[0] });
    };
    const visit = (node, onSpace, level) => {
      const bag = node.transientOptions;
      if (bag && typeof bag === 'object') {
        const keys = Object.keys(bag);
        if (onSpace) {
          if (keys.length > 0) {
            drop(bag, keys, WARNING_CODES.MISPLACED_SPACE_DECORATION,
              (k) => `A space cannot carry an option, so the transient "${k.join('", "')}" was dropped.`);
          }
        } else {
          const refused = keys.filter(k => TRANSIENT_REFUSED_OPTION_KEYS.has(k));
          if (refused.length > 0) {
            drop(bag, refused, WARNING_CODES.MISPLACED_TRANSIENT_OPTION, transientRefusalMessage);
          }
          const unsafe = Object.keys(bag).filter(k => !isLayerAttributeKey(k) && !isSafeAttributeName(k));
          // One sentence per name, so a hint the refusal gives names its own key.
          if (unsafe.length > 0) {
            drop(bag, unsafe, WARNING_CODES.UNSAFE_ATTRIBUTE_NAME,
              (k) => k.map(unsafeAttributeNameMessage).join(' '));
          }
        }
        if (Object.keys(bag).length === 0) delete node.transientOptions;
      }
      // Only the level's own list is walked: one written at another level is a
      // field of your own. What sits inside a space is on a space too. The
      // glyph-level space test is defensive: the space invariant runs just
      // before this pass and splits a mixed word into pure-space groups, so
      // today every space is caught one level up. Keeping it makes "a space
      // carries no transient decoration" an invariant rather than an artifact
      // of that ordering.
      const [children, childLevel] = ELEMENT_LIST[level];
      for (const child of node[children] ?? []) {
        const isSpace = childLevel === 'group'
          ? BlissSVGBuilder.#isRawSpaceGroup(child)
          : childLevel === 'character' && BlissSVGBuilder.#isSpaceGlyphNode(child);
        visit(child, onSpace || isSpace, childLevel);
      }
    };
    visit(this.#rawBlissObj, false, 'global');
  }

  // Positioning family (GH #18): `x`, `y` and the two kerning values are the
  // options a LAYOUT reads rather than an attribute the renderer copies, so
  // they need the same promotion an options object gets when it arrives as
  // DSL text: `x`/`y` onto the node as numbers, and any kerning spelling onto
  // the single numeric key. The DSL surface gets that inside the parser; every
  // other surface (constructor object input, `setOptions`, and the opts
  // argument of the add/insert/replace family) arrives here, where an option
  // set after construction lands on the authoring structure and never sees a
  // parse. Without this the option was accepted, serialized, round-tripped,
  // and changed nothing, with no warning.
  //
  // Runs on `#rawBlissObj` rather than the render clone, so the promotion also
  // reaches what `toString()`/`toJSON()` emit: an option set through the API
  // serializes exactly like the DSL spelling of the same value. It is
  // idempotent, so a later rebuild re-normalizes nothing; the warnings ride
  // `_parseWarnings`, the channel that survives a rebuild, so a conflict
  // reported once is still reported after an unrelated mutation.
  #normalizePositioningInvariant() {
    const raw = this.#rawBlissObj;
    const warnings = [];
    // A position arrives on two channels, the promoted field and the options
    // bag, and every scope reads both. Field first, and the order is
    // load-bearing: see normalizePositionFields.
    const normalize = (node, level) => {
      normalizePositionFields(node, warnings);
      extractPositionFromOptions(node, warnings, level);
    };
    // Parts nest (a composite part carries its own), and the parser promotes at
    // every depth, so this does too: a nested part is reachable through the API
    // (`glyph(0).part(0).part(1)`), where any other option already works.
    const walkParts = (parts) => {
      for (const part of parts ?? []) {
        normalize(part, 3);
        walkParts(part.parts);
      }
    };
    normalize(raw, 0);
    for (const group of raw.groups ?? []) {
      normalize(group, 1);
      for (const glyph of group.glyphs ?? []) {
        normalize(glyph, 2);
        // Kerning attaches to a character: it is the gap before THIS glyph, and
        // no other level has a spelling for it. There are no markers on this
        // path, so every kerning value present was written as an option.
        const kerning = kerningOptionEntries(glyph.options);
        if (kerning.length > 0) resolveKerning(glyph, undefined, kerning, warnings);
        walkParts(glyph.parts);
      }
    }
    if (warnings.length) (raw._parseWarnings ??= []).push(...warnings);
  }

  // Retention family: malformed SYNTAX is a parse-time warning, never
  // persisted. A malformed part token is a pure error node (an `{error}` node
  // with no codeName and no nested parts): `!` (Invalid format) or a code with
  // an unparseable `:x,y` suffix (MALFORMED_COORDINATES). Dropping only the bad
  // part would let a valid sibling collapse into a DIFFERENT valid character
  // (the E->F hazard: `B291;!;B97` -> `B291;B97`), so the WHOLE character is
  // dropped from render and BOTH serializations, keeping the parse-time warning
  // as the only trace (no persisted `{error}` node). Exempt: an UNKNOWN code
  // (`ZZ9`, a codeName that cannot yet resolve) is CONTENT, kept + warned
  // (define it later and it renders); a word/composite misused as a part
  // (WORD_AS_PART / COMPOSITE_AS_PART) carries a codeName or nested parts and
  // re-emits visibly; a compound-indicator glyph (glyph-level isIndicator) is
  // atomic. A fail-flagged word (group.errorCode) is dropped whole by
  // #normalizeFailedWordInvariant, so its glyphs are skipped. Runs FIRST among
  // the rebuild normalizers so a doomed glyph raises exactly one drop warning,
  // not also a space-part or indicator warning.
  //
  // The token counts at any depth: a definition the character names reads its
  // code string into nested parts (a typed glyph written alone is one part
  // named after it), and a malformed token there fails the character exactly
  // as one written in its place does.
  //
  // A part that names no code and holds no parts is such a token whether or
  // not it states an error: a composition object can hand one over bare (a
  // part of options only), and it draws as little as one the parser refused.
  static #malformedPartsOf(parts) {
    return parts.flatMap((part) => (!part.codeName && !(part.parts?.length > 0)
      ? [part]
      : Array.isArray(part.parts) ? BlissSVGBuilder.#malformedPartsOf(part.parts) : []));
  }

  #normalizeMalformedPartInvariant() {
    for (const group of this.#rawBlissObj.groups ?? []) {
      if (group.errorCode) continue;
      const glyphs = group.glyphs;
      if (!Array.isArray(glyphs)) continue;
      const doomed = [];
      for (let gi = 0; gi < glyphs.length; gi++) {
        const glyph = glyphs[gi];
        if (glyph.isIndicator === true) continue;
        const parts = glyph.parts;
        if (!Array.isArray(parts)) continue;
        const errorParts = BlissSVGBuilder.#malformedPartsOf(parts);
        if (errorParts.length === 0) continue;
        for (const p of errorParts) {
          // Mirror BlissElement's leaf-fail warning so the visibility survives
          // the drop: a code with a bad `:x,y` suffix names the coordinate
          // error, any other malformed token is UNKNOWN_CODE. The source is the
          // token as the parser read it; a failed part handed over in a
          // composition object carries only its error, which stands in, and
          // one that states none has no text to quote.
          const source = p.errorSource ?? p.error ?? 'unknown';
          if (p.errorCode === WARNING_CODES.MALFORMED_COORDINATES) {
            this.#mutationWarnings.push({ code: WARNING_CODES.MALFORMED_COORDINATES, message: p.error, source });
          } else {
            this.#mutationWarnings.push({ code: WARNING_CODES.UNKNOWN_CODE, message: `Unknown or invalid code: "${source}"`, source });
          }
        }
        doomed.push(gi);
      }
      for (let k = doomed.length - 1; k >= 0; k--) glyphs.splice(doomed[k], 1);
    }
  }

  // Retention family: a malformed word-level indicator (a doubled `;;`,
  // or a `;;` bound to a multi-word alias) fails the WHOLE word at parse
  // (group.errorCode = MALFORMED_WORD_INDICATOR, group.errorSource = the raw
  // text). The failed word is not content: it is dropped from render and BOTH
  // serializations, reserving no extent, and neither errorCode nor errorSource
  // is persisted. The parse-time warning (formerly surfaced by the element's L1
  // fail-render, gone with the group) is re-emitted here before the drop so it
  // survives; the drop makes the sweep warn once, not per rebuild. Runs before
  // #normalizeSpaceInvariant so its adjacent-space merge sees the post-drop
  // layout (a dropped middle word can leave two neighbor spaces).
  #normalizeFailedWordInvariant() {
    const groups = this.#rawBlissObj.groups;
    if (!Array.isArray(groups)) return;
    const survivors = [];
    for (const group of groups) {
      if (group.errorCode) {
        this.#mutationWarnings.push({
          code: group.errorCode,
          message: group.error,
          source: group.errorSource,
        });
        continue;
      }
      survivors.push(group);
    }
    if (survivors.length !== groups.length) this.#rawBlissObj.groups = survivors;
  }

  #rebuild() {
    this.#generation++;
    this.#elementsCache = undefined;
    this.#groupsCache = undefined;
    this.#warnings = [];
    // One wrap for the whole build: the report of an inline text, its shape
    // and both passes over the captions ask through it, so the app's function
    // is asked once for a text and every one of them gets the same answer.
    // The device's own font measures only where this runs in a browser that
    // will draw the text it measured.
    const measurer = deviceRunMeasurer();
    this.#textEnv = {
      ...(BlissSVGBuilder.#textDrawer !== null && { drawer: guardedTextDrawer(BlissSVGBuilder.#textDrawer) }),
      ...(measurer !== null && { measurer }),
    };
    // A caption's fixed gap is a rule for the boxes of built-in letters: a
    // caption the device's font draws keeps the font's own spacing.
    this.#captionEnv = { ...this.#textEnv, deviceOwnSpacing: true };

    this.#normalizeMalformedPartInvariant();
    this.#normalizeFailedWordInvariant();
    this.#normalizeSpacePartInvariant();
    this.#normalizeSpaceInvariant();
    this.#normalizeTransientInvariant();
    // Before the indicator invariant, which reads a part's `x` to decide
    // whether it is explicitly positioned (a positioned part does not convict a
    // preceding indicator), and after the space one, which strips a space's
    // option and its coordinate separately and would otherwise report one
    // written decoration twice.
    this.#normalizePositioningInvariant();
    this.#normalizeIndicatorInvariant();
    BlissSVGBuilder.#assignKeys(this.#rawBlissObj);

    // Re-derive position-dependent composite-as-part flags on the AUTHORING
    // structure (#rawBlissObj), before the render clone: a mutation (insertPart
    // via its `H;<code>` scaffold, removePart) can move a part to/from the
    // leading slot, staling the parse-time flag. Serialization reads
    // #rawBlissObj, so the flag must be accurate there, not only on the clone:
    // a genuinely-failed part re-emits by its written name while a
    // legal leading alias re-flattens. reflag only touches error/errorCode (no
    // expansion), so it is safe on the base-only structure; the clone inherits.
    BlissParser.reflagCompositeParts(this.#rawBlissObj);
    const blissObj = structuredClone(this.#rawBlissObj);

    // At render time, merge each group's word-level indicator
    // overlay onto its head glyph, on the clone only so #rawBlissObj (and the
    // handles that reference it) stay base-only. The head is the explicitly
    // marked glyph (isHeadGlyph), else the query-time fallback so a
    // structural mutation re-derives it instead of floating onto a stale stamp.
    for (const group of blissObj.groups ?? []) {
      if (group.wordIndicators && group.glyphs?.length) {
        const headIndex = resolveOverlayHeadIndex(group.glyphs);
        // Every glyph is empty: nothing can carry the rendered overlay. The
        // stored overlay persists (pure-state contract) but renders
        // nothing, exactly like the reparse of the serialized form.
        if (headIndex === -1) continue;
        const head = group.glyphs[headIndex];
        // Marked so the snapshot crowns the character the codes are drawn on.
        // Re-resolved from the merged parts it could move: the head gains
        // parts, so a skip-list character picked by priority would no longer
        // be skipped (`B1060/B578;;B99` would crown B1060, B99 drawn on B578).
        head.isHeadGlyph = true;
        // The overlay stores code STRINGS; this render-merge parse is
        // where a definition-baked misplacement (e.g. a global-only option
        // key inside an indicator definition) first becomes observable, so
        // its parse warnings must reach builder.warnings. #warnings was reset
        // above, so they re-derive per rebuild instead of accumulating.
        const trace = {};
        head.parts = mergeWordIndicatorsOntoHead(
          head, group.wordIndicators, blissElementDefinitions, (code) => {
            const parsed = BlissParser.parse(code);
            this.#warnings.push(...(parsed._parseWarnings ?? []));
            return parsed;
          }, trace
        );
        // A head with a part after one of its indicators, past its first part
        // (an indicator kept before a part positioned by hand, or before an
        // unknown code), has no indicator run at its end, so the merge leaves
        // it as it is. The overlay stays stored and saved, so it is reported
        // on every rebuild, as the reload of a save reports it, until a
        // mutation gives the head a shape it can merge onto.
        if (!trace.applied) {
          const { codes = [], stripSemantic } = group.wordIndicators;
          const overlay = ';;' + (stripSemantic ? '!' : '') + codes.join(';');
          this.#warnings.push({
            code: WARNING_CODES.MISPLACED_WORD_INDICATOR,
            message: `Word-level indicator (${overlay}) not applied: the word's head glyph has a non-indicator part after an indicator part, so the word-level indicator has nowhere to attach.`,
            source: overlay,
          });
        }
      }
    }

    // Captured BEFORE the options pass, which expands the bulk spellings
    // (`margin` becomes four keys, `grid-color` becomes five) and so can no
    // longer name what was written.
    const writtenKeys = Object.keys({
      ...(blissObj.options ?? {}), ...(blissObj.transientOptions ?? {}),
    });
    // All three sets below match the spelling AS WRITTEN, with no camelCase
    // canonicalization, because each answers "did this key produce that value"
    // and the options pass dispatches on the curated spelling alone.
    //
    // Every channel that can deliver an options bag resolves a curated name on
    // the way in: a bracket through `#parseOptions`, the options argument and
    // the mutation setters through `#toRaw`, a definition's defaults through
    // `#toCuratedSpelling`, and a composition object through the ingest walk.
    // So a key still spelled in camelCase by the time it reaches here is a name
    // nobody owns: it lands in the second bag, is emitted as typed and shapes
    // nothing. Canonicalizing here would name such a key as displaced, or as a
    // value to reduce, on the strength of work it never did.
    const writtenGeometryOptions = writtenKeys.filter(key => GEOMETRY_OPTION_KEYS.has(key));
    // The wider set, for the overflow report below: `svg-height` and the three
    // spacings never shape the viewBox, so they are absent above, but each can
    // put a number in the root that the format cannot carry.
    const writtenSizeOptions = writtenKeys.filter(key => SIZE_OPTION_KEYS.has(key));
    // Same rule, asked of the attribute channel: `[grid;gridColor=blue]` paints
    // nothing, so naming it as displaced would report a collision that never
    // happened.
    const writtenOptions = new Set(writtenKeys);

    this.#processAllOptions(blissObj, 'global');
    this.#reportLineCaptions(blissObj);
    this.#captions = this.#resolveCaptions(blissObj);

    const { charSpace, wordSpace, letterSpace, errorPlaceholder, ...remainingOptions } = blissObj.options ?? {};
    this.#sharedOptions = {
      charSpace: charSpace ?? 2,
      wordSpace: wordSpace ?? 8,
      letterSpace: letterSpace ?? 0,
      warnings: this.#warnings,
      textEnv: this.#textEnv,
      reportMissingLetters: (missing, text) => this.#reportMissingLetters(missing, '!' + text + '!', 'an inline text'),
      errorPlaceholder: errorPlaceholder === true,
      // Parsed once at module load and injected into the tree at RENDER time,
      // which is after the options pass has run over everything else, so it
      // needs its own. REFSQUARE carries a definition default (the dashes that
      // say "this is a placeholder"), and an option that never met the pass sits
      // in the computed bag under the author's spelling, where no emitter reads
      // it: the placeholder would draw as a solid square. Processed on a clone,
      // because the constant is shared by every builder and every rebuild.
      errorPlaceholderParts: (() => {
        const parts = structuredClone(ERROR_PLACEHOLDER_PARTS);
        for (const part of parts) this.#processAllOptions(part, 'part');
        return parts;
      })(),
      keys: new Set(),
      // The attributes of an element the tree paints itself (a word's, a
      // character's or a part's background), as [name, value] pairs, so a key
      // naming its class reaches it as one naming any other layer does, and
      // so do the keys written on the elements around it (`levels`,
      // #layerKeys). Read at render time, after the walk below has filled the
      // layer attributes. The tree translates their filters itself.
      layerAttributeEntries: (classes, computed, levels) =>
        Object.entries(layerAttributes(classes, computed, this.#authoredFor(classes, levels))),
      // The width the content group is drawn at, which every line and element
      // background that states no width of its own is drawn at: an author's
      // key where it reads as a width (writtenWidth); where a renderer cannot
      // read it, the width the group inherits from the root (inheritedWidth),
      // or the option's where that is wider, so a width only the renderer
      // reads (`5px`) sizes no box smaller than the option does; with no key,
      // the option's. Read at render time, after the walk below has filled the
      // layer attributes, for the boxes the tree sizes around what it draws.
      contentStrokeWidth: () => {
        const option = this.#processedOptions.strokeWidth ?? DEFAULT_STROKE_WIDTH;
        const written = this.#contentAttributes['stroke-width'];
        return written === undefined ? option : writtenWidth(written) ?? Math.max(option, inheritedWidth(this.#rootAttributes));
      },
      // The groups the content's lines inherit a join, a cap and a miter
      // limit from, each as { name: value }, nearest first: what an author's
      // keys write on the content group; the round join and cap it writes
      // where no key does; and what keys write on the root, which reaches the
      // lines only where the content group writes nothing (the miter limit) or
      // a value a renderer cannot read. Read at render time, as above, for how
      // far past those boxes a corner or an end draws.
      contentGroups: () => [{ ...this.#contentAttributes }, CONTENT_LINE_DEFAULTS, { ...this.#rootAttributes }],
    };
    if (blissObj._parseWarnings) {
      this.#warnings.push(...blissObj._parseWarnings);
      delete blissObj._parseWarnings;
    }
    blissObj.options = remainingOptions;
    this.#processedOptions = blissObj.options;

    // Global options split three ways: the named vocabulary was consumed above,
    // a `<layer>--<attribute>` key goes to the target it names, and a bare key
    // goes where it applies: the root <svg> for an attribute that describes the
    // image, the content group for everything else, which styles the symbol.
    // The grid and the background are never restyled by a bare key; they have
    // options of their own.
    // The two computed values that also reach the markup, resolved to the names
    // they reach it under. Everything else the library computes is consumed by
    // the emitters, and everything the author wrote is emitted exactly as typed.
    //
    // The rename happens HERE, while the published walk is being built, and not
    // inside the loop below. A lookup in the loop would reach the author's keys
    // too, and `strokeWidth` is a map KEY as well as an internal name: a bracket
    // can spell it, it is not curated vocabulary (the curated set holds kebab),
    // so it lands in the author's bag and a shared lookup renamed it to
    // `stroke-width` on its way out. That left one spelling half-working after
    // the split, setting the attribute while computing nothing, which is exactly
    // what the separation exists to end.
    //
    // Each entry is [the spelling a bracket carries, the attribute name, value].
    // The first is what a warning names: kebab-casing exactly these two gives
    // `stroke-width` and `color`, the options an author actually writes.
    //
    // At global scope this walk does not decide the markup, which surprises
    // everyone who reads it: `#svgCode` builds the content group from its own
    // paint defaults, where `stroke` is the computed colour and `stroke-width`
    // the computed width, and the value this walk writes lands on top of an
    // identical one. What it decides is the REPORT. Registering the two names
    // here is what lets a `content--stroke` collide with a curated `color` and
    // say so; delete the walk and the markup is byte-identical while the
    // collision goes silent. Element scope is the opposite: there the walk is
    // the only thing that emits them.
    const publishedPairs = [...PUBLICATION_MAP].flatMap(([name, attribute]) =>
      // Own-key test, not `in`, which walks the prototype chain.
      Object.hasOwn(this.#processedOptions, name)
        ? [[camelToKebab(name), attribute, this.#processedOptions[name]]]
        : []);
    this.#rootAttributes = {};
    this.#contentAttributes = {};
    this.#layerAttributes = {};
    this.#globalVectorEffect = undefined;
    this.#globalAnchorAttributes = {};
    // One setter per element a key can land on, so a collision is judged where
    // two values would meet and nowhere else: `root--stroke` beside `color`
    // reaches two elements and collides with nothing, while `content--stroke`
    // beside `color` is two values for one attribute of one element.
    const attributeSetter = (attributes, element) => {
      // Which key wrote each attribute, and whether it named the element
      // explicitly. Explicit beats resolved in EITHER order, so this is an
      // invariant rather than an artifact of the iteration order, the same way
      // the element emitter resolves an explicit `stroke` against a `color`.
      const sources = new Map();
      return (name, key, explicit, value) => {
        const prior = sources.get(name);
        // Two bare keys are one channel and keep the silence they have always
        // had. NOT last-wins, though it reads that way: the walk below visits
        // the published pair before the author's keys, so a raw `stroke` lands
        // second and beats a curated `color` whatever order they were written
        // in. The report exists for the collision a target prefix creates,
        // between a bare key and the prefixed spelling of the same attribute.
        if (prior && (explicit || prior.explicit)) {
          const winner = explicit ? key : prior.key;
          const loser = explicit ? prior.key : key;
          this.#warnings.push({
            code: WARNING_CODES.MULTIPLE_ATTRIBUTE_VALUES,
            message: `"${winner}" and "${loser}" both set "${name}" on ${element}, and only one value can be written there, so "${winner}" was used: a key that names its target beats one that has to be resolved to it. Remove whichever you did not mean.`,
            source: loser,
          });
          if (!explicit) return;
        }
        sources.set(name, { key, explicit });
        attributes[name] = value;
      };
    };
    const setRootAttribute = attributeSetter(this.#rootAttributes, 'the root');
    const setContentAttribute = attributeSetter(this.#contentAttributes, 'the content group');

    // Whether the element a target names is painted at all, decided from the
    // processed options exactly as the emitters decide it. A report about what an
    // attribute DOES is silent where nothing draws; UNKNOWN_LAYER, which reports
    // whether a target EXISTS, is deliberately not gated this way.
    //
    // Per element for the background, where the paper rect and the three zones
    // are mutually exclusive and that choice is already settled here: naming a
    // zone the author never asked for would name an element their output does
    // not contain. Per LAYER for the grid, because which lines survive a crop is
    // known only at render, where a warning would double on every repeated
    // svgCode read. Anything else counts as drawn, so a painted element added
    // later reports rather than falling silent.
    const { grid, background, backgroundTop, backgroundMid, backgroundBottom } = this.#processedOptions;
    const hasZones = Boolean(backgroundTop || backgroundMid || backgroundBottom);
    const backgroundDraws = new Map([
      ['backgroundZone', !hasZones && Boolean(background)],
      ['zoneTop', hasZones && Boolean(backgroundTop || background)],
      ['zoneMid', hasZones && Boolean(backgroundMid || background)],
      ['zoneBottom', hasZones && Boolean(backgroundBottom || background)],
    ]);
    const elementIsDrawn = (element) => {
      if (element.startsWith('grid')) return Boolean(grid);
      if (backgroundDraws.has(element)) return backgroundDraws.get(element);
      return true;
    };
    // A container is drawn when any child it wraps is. Deliberately not
    // elementIsDrawn, whose true-by-default answer is meant for a painted
    // element it has not been taught about: `background` is a wrapper rather
    // than one of the rects it knows, so that answer would be true with nothing
    // drawn at all. Each container is named, and one added later without an arm
    // here reports whether or not it drew, which is loudly wrong rather than
    // silently inheriting the background's answer.
    const containerIsDrawn = (layer) => {
      // The root and the content group it wraps are written for every picture.
      if (layer === 'root') return true;
      if (layer === 'grid') return Boolean(grid);
      if (layer === 'background') return [...backgroundDraws.values()].some(Boolean);
      return true;
    };

    // Published pair first, then the author's keys. Two bags have no order
    // between them, so the order is stated here rather than inherited from how
    // one bag happened to be built. It reproduces exactly what that bag did: the
    // options pass rebuilt it with every curated key ahead of every raw one, so
    // a raw `stroke` landed second and beat a curated `color` whatever order the
    // author wrote the two in.
    for (const [key, attrName, value] of [
      ...publishedPairs,
      // An author's key IS its own attribute name. Nothing renames it.
      ...Object.entries(blissObj.authoredOptions ?? {}).map(([k, v]) => [k, k, v]),
    ]) {
      if (INTERNAL_OPTIONS.has(key)) continue;
      if (isLayerAttributeKey(key)) {
        // The prefixed channel is RAW: the name after `--` is emitted verbatim,
        // with no alias remapping and no kebab-casing. That is what makes an
        // attribute reachable whose name a named option has taken (`color`),
        // and what makes a camelCase SVG attribute expressible.
        //
        // RAW means we do not rename or reinterpret the attribute. It does not
        // mean we will help write a file that cannot be parsed, so the NAME is
        // judged first.
        // The judge is the one a key written below global scope is reported
        // by, so the same key says the same thing wherever it is written. A
        // name that declares the document breaks it wherever it lands, so that
        // refusal reaches further than the root; the library's own stamp
        // collides with nothing below the root, so it is refused behind the
        // root prefix alone. An unknown target is kept in the options bag so it
        // round-trips, on the UNKNOWN_ family's logic: `foo` may become a layer
        // later, exactly as an unknown code may be define()d afterwards. An
        // unsafe name has already been reported by the options pass, which
        // judges every key at every scope, so it is only skipped here.
        const nameRefusal = layerKeyNameRefusal(key);
        if (nameRefusal) {
          if (nameRefusal.code !== WARNING_CODES.UNSAFE_ATTRIBUTE_NAME) this.#warnings.push(nameRefusal);
          continue;
        }
        // No exception for the link attributes: `root--href` names an element
        // as `root--role` does, and only a bare global `href` builds a link.
        const target = parseLayerAttributeKey(key);
        // Judged after the refusal above, so a name we drop is never also
        // described as landing somewhere. No `continue` below it: the value IS
        // emitted where it was asked for, and only the silence about it goes.
        const container = CONTAINER_SHADOWED_ATTRIBUTES.get(target.layer);
        if (container?.names.includes(target.attribute) && containerIsDrawn(target.layer)) {
          const fix = `${container.childTarget}--${target.attribute}`;
          this.#warnings.push({
            code: WARNING_CODES.MISPLACED_CONTAINER_ATTRIBUTE,
            // What an author can observe, and nothing about the mechanism: the
            // paint names are inherited and the child's own value beats them,
            // while `x`, `y`, `width`, `height` and `d` are geometry a group
            // never carries, so naming inheritance would be false for half the
            // list. The root has one child that matters, so it is named.
            message: target.layer === 'root'
              ? `"${key}" was emitted on the root <svg>, but the content group carries its own "${target.attribute}", and that is the value that takes effect, so the one written on the root never shows. Write "${fix}" to reach the content group.`
              : `"${key}" was emitted on the ${target.layer} group, but each of its children carries its own "${target.attribute}", and the child's value is the one that takes effect, so the one written on the group never shows. Write "${fix}" to reach the children themselves.`,
            source: key,
          });
        }
        // The prefix suspends name RESOLUTION, never name GUARDS, so a prefixed
        // root or content key has faced every guard the bare branch faces (the
        // stamp's among them, in the judge above). It goes into the same map
        // the bare keys build, which is what lets the collision report, the
        // geometry displacement report and the element's attribute merge see it
        // without knowing it arrived prefixed.
        if (target.layer === 'root') {
          setRootAttribute(target.attribute, key, true, value);
          continue;
        }
        if (target.layer === 'content') {
          setContentAttribute(target.attribute, key, true, value);
          continue;
        }
        (this.#layerAttributes[target.layer] ??= {})[target.attribute] = value;
        continue;
      }
      if (!isSafeAttributeName(key)) continue;
      if (isDocumentDefiningAttribute(attrName) || isLibraryOwnedRootAttribute(attrName)) {
        this.#warnings.push({
          code: WARNING_CODES.RESERVED_ATTRIBUTE_NAME,
          message: reservedAttributeMessage(attrName),
          source: key,
        });
        continue;
      }
      // The link attributes go on the <a> the emitter draws around the content
      // group, and only when the href is one a link may carry; no element here
      // carries them.
      if (ANCHOR_ATTRIBUTE_NAMES.includes(attrName)) {
        this.#globalAnchorAttributes[attrName] = value;
        continue;
      }
      // vector-effect is not inherited, so on a group it would be a dead
      // attribute; it is relocated onto the content's paths, where it takes
      // effect. That repairs the library's OWN default destination, so it
      // belongs to the bare key alone: `content--vector-effect` and
      // `root--vector-effect` name an element deliberately and stay there as
      // written, dead, and neither collides with this one.
      if (attrName === 'vector-effect') {
        this.#globalVectorEffect = value;
        continue;
      }
      (isImageAttribute(attrName) ? setRootAttribute : setContentAttribute)(attrName, key, false, value);
    }

    // A raw target displaces a written curated option when both reach the same
    // attribute on the same painted element. Judged on the two WRITTEN keys:
    // MULTIPLE_ reports that the input said a thing twice, which is why two
    // equal values still raise it. A raw key that displaces only a library
    // DEFAULT is silent, since one statement from the author is not two.
    // Collected before it is reported, because one raw key reaching five line
    // families is ONE statement about the input, and the reader still needs to
    // know which elements it reached.
    //
    // Read from #layerAttributes and the element backgrounds' keys and never
    // from the options bags: a refused raw key (an unsafe or a reserved name)
    // is still in its bag and reaches no markup, so the bag would report a
    // displacement that never happened. The maps are what the emitters
    // actually consume.
    //
    // Run twice, over the elements each moment can judge: here for the ones
    // the builder draws, and once the element tree is built for the element
    // backgrounds, which only the tree knows it draws. `instancesOf(element)`
    // lists, for each drawn instance of that element, the keys written on the
    // elements around it (#layerKeys' `levels`): `[[]]` for an element the
    // builder draws, which only the global bracket reaches, and none for one
    // not drawn.
    const reportDisplacedOptions = (instancesOf, isWritten) => {
      const displaced = new Map();
      for (const [element, attributes] of Object.entries(CURATED_ATTRIBUTE_SOURCES)) {
        const classes = ELEMENT_CLASSES[element];
        for (const levels of instancesOf(element)) {
          const keys = this.#layerKeys(classes, levels);
          for (const [attribute, chain] of Object.entries(attributes)) {
            // The key in force wins: the nearest, then the most specific
            // target, the same rule the emitter applies.
            const rawKey = keys.filter(([name]) => name === attribute).at(-1)?.[2];
            const curatedKey = chain.find(isWritten);
            if (!rawKey || !curatedKey) continue;
            // One report per key, however many instances it reaches.
            const id = `${rawKey} ${curatedKey}`;
            if (!displaced.has(id)) displaced.set(id, { rawKey, curatedKey, attribute, elements: new Set() });
            displaced.get(id).elements.add(targetOfClass(classes.at(-1)));
          }
        }
      }
      for (const { rawKey, curatedKey, attribute, elements } of displaced.values()) {
        this.#warnings.push({
          code: WARNING_CODES.MULTIPLE_ATTRIBUTE_VALUES,
          message: `"${rawKey}" and "${curatedKey}" both set "${attribute}" on ${[...elements].join(', ')}, so "${rawKey}" was used: a key that names its target beats one that has to be resolved to it. Remove whichever you did not mean.`,
          source: curatedKey,
        });
      }
    };
    const drawnByTree = new Set(Object.values(BACKGROUND_AREA_ELEMENTS));
    reportDisplacedOptions((element) => (!drawnByTree.has(element) && elementIsDrawn(element) ? [[]] : []),
      (key) => writtenOptions.has(key));

    // A written viewBox states the value the geometry options exist to compute,
    // so it wins and they are named rather than left looking effective.
    if (this.#rootAttributes['viewBox'] && writtenGeometryOptions.length > 0) {
      this.#warnings.push({
        code: WARNING_CODES.MULTIPLE_GEOMETRY_VALUES,
        message: `The viewBox was written directly, so "${writtenGeometryOptions.join('", "')}" no longer shapes it. Remove the viewBox to size the picture with the options, or remove the options to size it by hand.`,
        source: writtenGeometryOptions.join(', '),
      });
    }

    this.composition = new BlissElement(blissObj, { sharedOptions: this.#sharedOptions });
    this.#giveCaptionRooms();

    // The element backgrounds' displacements, now that the tree says which it
    // draws and which keys reach each. One is drawn only where a `background`
    // was written on its element, so every key in their chains counts as
    // written.
    const drawnBackgrounds = this.composition.drawnBackgrounds;
    reportDisplacedOptions((element) => drawnBackgrounds
      .filter(drawn => drawn.element === element).map(drawn => drawn.levels), () => true);

    // The output side. Every value that got here passed its own gate, so what
    // is judged is the arithmetic: two terms can sum past the largest double,
    // and the six-times presentation multiplier can run off the end of one that
    // survived on its own. No input gate can see either.
    //
    // It runs here rather than in the `#svgCode` getter so the warning is
    // raised by construction like every other one. From the getter, this single
    // code would be absent until somebody read the markup, and would need its
    // own guard against piling up on a second read.
    const carriedNumbers = (geometry) => [
      geometry.viewBoxX, geometry.viewBoxY, geometry.viewBoxWidth, geometry.viewBoxHeight,
      geometry.svgWidth, geometry.svgHeight,
    ];
    // A caption's letters are judged with them: where the root is sized by
    // hand, a caption size no letter can be written at leaves every one of
    // those numbers finite, and the picture could still not be written.
    const carried = () => carriedNumbers(this.#computeGeometry()).every((value) => Number.isFinite(value))
      && this.#captions?.unfit !== true;
    if (!carried()) {
      // Removing them IS the fallback: the getter's own `?? 0.75` and `?? 0`
      // then supply the defaults, so the picture comes out sized exactly as it
      // would have been had none of them been written, and `#computeGeometry`
      // needs no second mode. A spacing is the one cause this cannot answer,
      // because it is baked into the composition long before the geometry can
      // be judged; the report is the whole remedy there.
      for (const key of COMPUTED_GEOMETRY_INPUTS) delete this.#processedOptions[key];
      // A caption's size and offset size the picture as those do, and fall
      // back with them: every caption is laid out as if neither was written.
      // Their rooms were given at the sizes just dropped, so the line is
      // placed again for the ones they have now.
      if (this.#captions !== null) {
        this.#captions = this.#resolveCaptions(blissObj, false);
        this.#giveCaptionRooms();
      }
      // Whether the drop WORKED is a different question from whether a size
      // option was written, and only the first is any use to the author: a
      // spacing is in `writtenSizeOptions` because it is a value to reduce,
      // yet absent from the list just deleted, for the reason above. Asking
      // the arithmetic is the only honest test. It costs one pure pass on a
      // path that has already failed, and it stays right if the set of causes
      // the fallback cannot answer ever changes.
      const repaired = carried();
      // Three outcomes, and the one that names nothing leads. A glyph position or a
      // kerning value written as an OPTION (`[x=1e308]>B291`) gates on finite
      // alone, so it widens the composition from ELEMENT scope, where this
      // builder-scope set cannot see it. Naming the options anyway printed an
      // empty pair of quotes and told the author to reduce nothing.
      // Only the repaired arm may accuse the options it names. There, dropping
      // them put the size back, so they demonstrably produced it. In the
      // surviving arm they demonstrably did not, and one of them can be
      // entirely innocent: `[char-space=2]||[x=1e308]>B291` names `char-space`
      // at its own default, because the position that really caused it sits at
      // element scope where this builder-scope set cannot see it. So that arm
      // states the outcome, offers the names as somewhere to look, and names
      // the other cause as well, which is the remedy the empty arm gives and
      // which is otherwise unreachable the moment any size option is written.
      // A word writes a size or an offset for its own caption, where the
      // picture's written keys do not show it.
      const wordCaptionMeasures = ['caption-offset', 'caption-size'].filter((key) =>
        (blissObj.groups ?? []).some((group) => Object.hasOwn(group.captionOptions ?? {}, key)));
      const sizeOptions = [...new Set([...writtenSizeOptions, ...wordCaptionMeasures])];
      const names = `"${sizeOptions.join('", "')}"`;
      this.#warnings.push({
        code: WARNING_CODES.OUT_OF_RANGE_COMPUTED_GEOMETRY,
        message: sizeOptions.length === 0
          ? `The content works out to a picture size the SVG format cannot carry, and no option that sizes the picture was written to drop. Reduce the positions or kerning that spread it until the width, height and viewBox come out finite.`
          : repaired
            ? `${names} works out to a picture size the SVG format cannot carry, so every option that sizes the picture was dropped. Reduce the values until the width, height and viewBox come out finite.`
            : `The picture works out to a size the SVG format cannot carry, and dropping the options that size it did not undo that, so the picture still carries that size. Reduce ${names}, or the positions and kerning that spread the composition, until the width, height and viewBox come out finite.`,
        source: sizeOptions.join(', '),
      });
    }
  }

  /**
   * Returns warnings generated during parsing/rendering, followed by any
   * one-time mutation warnings (e.g. an overlay dropped by mergeWithNext).
   * Each warning has { code, message, source } describing the issue.
   * @returns {Array<{ code: string, message: string, source: string }>}
   */
  get warnings() {
    return [...this.#warnings, ...this.#mutationWarnings];
  }

  #elementsCache;

  /**
   * Returns the root element snapshot — a frozen tree of all element data.
   * Cached on first access (builder instances are immutable).
   *
   * @returns {ElementSnapshot} Frozen root snapshot with nested children
   */
  get elements() {
    if (!this.#elementsCache) {
      this.#elementsCache = this.composition.snapshot();
    }
    return this.#elementsCache;
  }

  /**
   * Depth-first traversal of all element snapshots.
   * Return false from the callback to stop traversal early.
   *
   * @param {function(ElementSnapshot): boolean|void} callback
   */
  traverse(callback) {
    function walk(el) {
      if (callback(el) === false) return false;
      for (const child of el.children) {
        if (walk(child) === false) return false;
      }
    }
    walk(this.elements);
  }

  /**
   * Find all element snapshots matching a predicate.
   *
   * @param {function(ElementSnapshot): boolean} predicate
   * @returns {ElementSnapshot[]}
   */
  query(predicate) {
    const results = [];
    this.traverse(el => { if (predicate(el)) results.push(el); });
    return results;
  }

  /**
   * Look up an element by its snapshot key, returning a live ElementHandle.
   *
   * @param {string} key
   * @returns {ElementHandle|null}
   */
  getElementByKey(key) {
    // The authoring tree is searched, each element by the key it is drawn
    // with (`#drawnKey`, the rule that names its snapshot), so a part is found
    // by a key set on it, which the authoring part holds in its options, and at
    // any depth. An indicator a `;;` word overlay adds lives only in the
    // resolved tree, so it has no node to hand out and is not found.
    for (const group of this.#rawBlissObj.groups ?? []) {
      if (BlissSVGBuilder.#drawnKey(group) === key) return new ElementHandle(this.#mutationCtx, 1, group);
      for (const glyph of group.glyphs ?? []) {
        if (BlissSVGBuilder.#drawnKey(glyph) === key) return new ElementHandle(this.#mutationCtx, 2, glyph, group);
        const part = this.#partWithKey(glyph.parts, key, 3, { group, glyph });
        if (part) return part;
      }
    }
    return null;
  }

  // A handle to the part drawn with `key` among `parts` or inside them, at
  // `level`, their depth; null when there is none.
  #partWithKey(parts, key, level, parentRef) {
    for (const part of parts ?? []) {
      if (BlissSVGBuilder.#drawnKey(part) === key) return new ElementHandle(this.#mutationCtx, level, part, parentRef);
      const inner = this.#partWithKey(part.parts, key, level + 1, parentRef);
      if (inner) return inner;
    }
    return null;
  }

  // The key an element is drawn with: the one written in its options, as its
  // text, unless that text is empty or the key was written bare (stored as
  // `true`), neither of which names anything; otherwise its own. The options
  // pass names the element's snapshot by this rule, and a handle finds its
  // snapshot by it.
  static #drawnKey(node) {
    const written = node.options?.key;
    if (written === undefined || written === true) return node.key;
    const name = textOfValue(written);
    return name === '' ? node.key : name;
  }

  // --- Live Navigation ---

  #getNonSpaceGroupIndices() {
    const indices = [];
    const groups = this.#rawBlissObj.groups || [];
    for (let i = 0; i < groups.length; i++) {
      if (!BlissSVGBuilder.#isRawSpaceGroup(groups[i])) {
        indices.push(i);
      }
    }
    return indices;
  }

  /**
   * Returns a live ElementHandle for the non-space group at the given index.
   * @param {number} index
   * @returns {ElementHandle|null}
   */
  group(index) {
    const indices = this.#getNonSpaceGroupIndices();
    if (index < 0) index = indices.length + index;
    if (!Number.isInteger(index) || index < 0 || index >= indices.length) return null;
    const rawGroup = this.#rawBlissObj.groups[indices[index]];
    return new ElementHandle(this.#mutationCtx, 1, rawGroup);
  }

  /**
   * Returns a live ElementHandle for any group (including spaces) at the given raw index.
   * @param {number} index - Raw index (supports negative: -1 = last)
   * @returns {ElementHandle|null}
   */
  element(index) {
    const groups = this.#rawBlissObj.groups;
    if (index < 0) index = groups.length + index;
    if (!Number.isInteger(index) || index < 0 || index >= groups.length) return null;
    return new ElementHandle(this.#mutationCtx, 1, groups[index]);
  }

  /**
   * Total number of raw groups (including space groups).
   * @returns {number}
   */
  get elementCount() {
    return this.#rawBlissObj.groups.length;
  }

  /**
   * Returns a live ElementHandle for the glyph at the given flat index across all groups.
   * @param {number} flatIndex
   * @returns {ElementHandle|null}
   */
  glyph(flatIndex) {
    const indices = this.#getNonSpaceGroupIndices();
    if (flatIndex < 0) {
      let total = 0;
      for (const gi of indices) {
        total += (this.#rawBlissObj.groups[gi].glyphs || []).length;
      }
      flatIndex = total + flatIndex;
    }
    if (!Number.isInteger(flatIndex) || flatIndex < 0) return null;
    let count = 0;
    for (const gi of indices) {
      const group = this.#rawBlissObj.groups[gi];
      const glyphs = group.glyphs || [];
      if (flatIndex < count + glyphs.length) {
        return new ElementHandle(this.#mutationCtx, 2, glyphs[flatIndex - count], group);
      }
      count += glyphs.length;
    }
    return null;
  }

  /**
   * Returns a live ElementHandle for the part at the given flat index across all glyphs.
   * @param {number} flatIndex
   * @returns {ElementHandle|null}
   */
  part(flatIndex) {
    const indices = this.#getNonSpaceGroupIndices();
    if (flatIndex < 0) {
      let total = 0;
      for (const gi of indices) {
        for (const glyph of (this.#rawBlissObj.groups[gi].glyphs || [])) {
          total += (glyph.parts || []).length;
        }
      }
      flatIndex = total + flatIndex;
    }
    if (!Number.isInteger(flatIndex) || flatIndex < 0) return null;
    let count = 0;
    for (const gi of indices) {
      const group = this.#rawBlissObj.groups[gi];
      const glyphs = group.glyphs || [];
      for (const glyph of glyphs) {
        const parts = glyph.parts || [];
        if (flatIndex < count + parts.length) {
          return new ElementHandle(this.#mutationCtx, 3, parts[flatIndex - count], { group, glyph });
        }
        count += parts.length;
      }
    }
    return null;
  }

  /**
   * Returns a frozen snapshot of the element tree.
   * @returns {ElementSnapshot}
   */
  snapshot() {
    return this.elements;
  }

  // --- Builder Convenience Methods ---

  /**
   * Appends a new glyph group with automatic space management.
   * @param {string} [code] - DSL code string; empty, whitespace-only, or omitted appends an empty group
   * @param {Object | { defaults?: Object, overrides?: Object }} [opts]
   * @returns {this}
   */
  addGroup(code, opts) {
    assertCodeArg('addGroup', code);
    assertOptsArg('addGroup', opts);
    const nonSpaceCount = this.#getNonSpaceGroupIndices().length;
    return this.insertGroup(nonSpaceCount, code, opts);
  }

  /**
   * Inserts a new glyph group at the given semantic (non-space) index
   * with automatic space management.
   * @param {number} index - Semantic non-space group index (supports negative: -1 = before last)
   * @param {string} [code] - DSL code string; empty, whitespace-only, or omitted inserts an empty group
   * @param {Object | { defaults?: Object, overrides?: Object }} [opts]
   * @returns {this}
   */
  insertGroup(index, code, opts) {
    assertCodeArg('insertGroup', code);
    assertOptsArg('insertGroup', opts);
    if (!Number.isInteger(index)) return this;
    const newGroup = this.#parseGroupWithOpts(code, opts);
    const groups = this.#rawBlissObj.groups;
    const indices = this.#getNonSpaceGroupIndices();
    if (index < 0) index = indices.length + index;

    if (groups.length === 0 || indices.length === 0) {
      // Empty — just push, no spaces needed
      groups.push(newGroup);
    } else if (index <= 0) {
      // Insert at start: [newGroup, space, ...existing]
      groups.splice(0, 0, newGroup, BlissSVGBuilder.#makeSpaceGroup());
    } else if (index >= indices.length) {
      // Insert at end: [...existing, space, newGroup]
      groups.push(BlissSVGBuilder.#makeSpaceGroup());
      groups.push(newGroup);
    } else {
      // Insert in middle: [space, newGroup] right after the previous word, so
      // every space already there keeps the word after it, the one its width
      // was decided against. removeGroup takes the new word back out with the
      // space before it.
      const rawIndex = indices[index - 1] + 1;
      groups.splice(rawIndex, 0, BlissSVGBuilder.#makeSpaceGroup(), newGroup);
    }

    this.#rebuild();
    return this;
  }

  /**
   * Appends a glyph to the last non-space group (creates one if empty).
   * An omitted, empty, or whitespace-only code appends an empty glyph.
   * @param {string} [code] - DSL code string
   * @param {Object | { defaults?: Object, overrides?: Object }} [opts]
   * @returns {this}
   */
  addGlyph(code, opts) {
    assertCodeArg('addGlyph', code);
    assertOptsArg('addGlyph', opts);
    const indices = this.#getNonSpaceGroupIndices();
    if (indices.length === 0) {
      // Empty builder: validate at glyph level FIRST. The scaffold group is
      // attached only after the handle call succeeds, so a rejected arg
      // leaves the builder untouched, and opts land at glyph level exactly
      // as they do on a non-empty builder.
      const newGroup = { glyphs: [] };
      new ElementHandle(this.#mutationCtx, 1, newGroup).addGlyph(code, opts);
      this.#rawBlissObj.groups.push(newGroup);
      this.#rebuild();
      return this;
    }
    const lastGi = indices[indices.length - 1];
    const rawGroup = this.#rawBlissObj.groups[lastGi];
    const handle = new ElementHandle(this.#mutationCtx, 1, rawGroup);
    handle.addGlyph(code, opts);
    return this;
  }

  /**
   * Appends a part to the last non-space group's last glyph (on an empty
   * document, creates the group and a glyph around the part).
   * A part references a shape, so an omitted or empty code throws;
   * use addGlyph('') to reserve an empty slot instead.
   * @param {string} code - DSL code string resolving to exactly one part
   * @param {Object | { defaults?: Object, overrides?: Object }} [opts]
   * @returns {this}
   */
  addPart(code, opts) {
    assertCodeArg('addPart', code);
    assertOptsArg('addPart', opts);
    const indices = this.#getNonSpaceGroupIndices();
    if (indices.length === 0) {
      // Empty builder: validate at part level FIRST. The scaffold group is
      // attached only after the handle call succeeds, so a rejected arg
      // leaves the builder untouched, and opts land at part level exactly
      // as they do on a non-empty builder.
      const newGroup = { glyphs: [] };
      new ElementHandle(this.#mutationCtx, 1, newGroup).addPart(code, opts);
      this.#rawBlissObj.groups.push(newGroup);
      this.#rebuild();
      return this;
    }
    const lastGi = indices[indices.length - 1];
    const rawGroup = this.#rawBlissObj.groups[lastGi];
    const handle = new ElementHandle(this.#mutationCtx, 1, rawGroup);
    handle.addPart(code, opts);
    return this;
  }

  /**
   * Removes the non-space group at the given semantic index.
   * @param {number} index - Semantic index (supports negative)
   * @returns {this}
   */
  removeGroup(index) {
    const indices = this.#getNonSpaceGroupIndices();
    if (index < 0) index = indices.length + index;
    if (!Number.isInteger(index) || index < 0 || index >= indices.length) return this;
    const rawIndex = indices[index];
    this.#removeGlyphGroup(this.#rawBlissObj, rawIndex);
    this.#rebuild();
    return this;
  }

  /**
   * Replaces the non-space group at the given semantic index.
   * @param {number} index - Semantic index (supports negative)
   * @param {string} [code] - DSL code string; empty, whitespace-only, or omitted swaps in an empty group
   * @param {Object | { defaults?: Object, overrides?: Object }} [opts]
   * @returns {this}
   */
  replaceGroup(index, code, opts) {
    assertCodeArg('replaceGroup', code);
    assertOptsArg('replaceGroup', opts);
    const indices = this.#getNonSpaceGroupIndices();
    if (index < 0) index = indices.length + index;
    if (!Number.isInteger(index) || index < 0 || index >= indices.length) return this;
    const newGroup = this.#parseGroupWithOpts(code, opts);
    const rawIndex = indices[index];
    this.#rawBlissObj.groups[rawIndex] = newGroup;
    this.#rebuild();
    return this;
  }

  /**
   * Merges another builder's content into this one. Appends the other
   * builder's word groups (with a space group between) and discards
   * its global options. The other builder is not modified.
   *
   * @param {BlissSVGBuilder} other
   * @returns {this}
   */
  merge(other) {
    if (!other || typeof other.toJSON !== 'function') {
      throw new Error('merge() requires a BlissSVGBuilder instance');
    }

    const otherRaw = other.toJSON({ deep: true });
    const otherGroups = otherRaw.groups;
    if (!otherGroups || otherGroups.length === 0) return this;

    // Filter out groups that are only spaces (no real content)
    const hasContent = otherGroups.some(
      g => !BlissSVGBuilder.#isRawSpaceGroup(g)
    );
    if (!hasContent) return this;

    // Re-ingest toJSON output into internal format (same order as constructor).
    // What arrives is saved composition data, so it meets the admission stage
    // as a composition object does. `other` is whatever answers toJSON(), a
    // builder from another copy of the library included, and a key such a
    // builder kept would otherwise be merged in unjudged and saved.
    const warn = (warning) => this.#mutationWarnings.push(warning);
    for (const group of otherGroups) BlissSVGBuilder.#admitAuthoredBags(group, 'group', warn);
    // A deep toJSON arrives expanded, so what is left to expand here is a part
    // whose code was unknown when `other` was built and has been defined
    // since. A key misplaced in that definition's code string is reported like
    // any other this merge causes.
    BlissSVGBuilder.#normalizeAuthoredPartCodes(otherGroups);
    BlissParser.expandParts({ groups: otherGroups }, warn);
    BlissSVGBuilder.#normalizeGlyphCodes(otherGroups);
    // Parity with the constructor's object-ingest: a partless glyph node
    // normalizes to the first-class empty glyph. A no-op today (a builder's
    // toJSON never emits a bare partless node, it emits `{ parts: [] }`), so
    // this only guards a future toJSON shape or re-ingest path from re-opening
    // the phantom-advance defect the constructor pass already closes.
    BlissSVGBuilder.#normalizePartlessGlyphs(otherGroups);
    BlissSVGBuilder.#flagWordParts({ groups: otherGroups });

    const groups = this.#rawBlissObj.groups;

    // Insert space before appended content if this builder has content
    const hasExisting = groups.some(
      g => !BlissSVGBuilder.#isRawSpaceGroup(g)
    );
    if (hasExisting) {
      groups.push(BlissSVGBuilder.#makeSpaceGroup());
    }

    groups.push(...otherGroups);
    this.#rebuild();
    return this;
  }

  /**
   * Splits this builder into two at the given non-space group boundary.
   * This builder keeps groups 0 through groupIndex-1. A new builder is
   * returned with groups from groupIndex onward. Both builders share the
   * same global options. Space groups at the split boundary are consumed.
   *
   * @param {number} groupIndex - Non-space group index (1 to groupCount-1)
   * @returns {BlissSVGBuilder} New builder with the right-half groups
   */
  splitAt(groupIndex) {
    const indices = this.#getNonSpaceGroupIndices();
    if (indices.length < 2) {
      throw new Error('splitAt() requires at least 2 groups');
    }
    if (!Number.isInteger(groupIndex) || groupIndex <= 0 || groupIndex >= indices.length) {
      throw new Error(
        `splitAt(${groupIndex}) is out of range: must be between 1 and ${indices.length - 1} (inclusive) for a builder with ${indices.length} groups`
      );
    }

    // Find the raw index of the split point
    const rawSplitIndex = indices[groupIndex];

    // Extract right-half groups (from rawSplitIndex onward)
    const rightGroups = this.#rawBlissObj.groups.splice(rawSplitIndex);

    // Clean up: remove trailing space groups from the left half
    while (
      this.#rawBlissObj.groups.length > 0 &&
      BlissSVGBuilder.#isRawSpaceGroup(
        this.#rawBlissObj.groups[this.#rawBlissObj.groups.length - 1]
      )
    ) {
      this.#rawBlissObj.groups.pop();
    }

    // Clean up: remove leading space groups from the right half
    while (
      rightGroups.length > 0 &&
      BlissSVGBuilder.#isRawSpaceGroup(rightGroups[0])
    ) {
      rightGroups.shift();
    }

    // Rebuild the left half (this builder)
    this.#rebuild();

    // Build the right half as a new builder with the same global options. The
    // composition's position is one of them, and it is held on the root's own
    // `x`/`y` field (where every rebuild puts a `[x=5]||`), not in the bag, so
    // it is copied beside the bag.
    const rightObj = {
      groups: rightGroups,
    };
    if (this.#rawBlissObj.options) {
      rightObj.options = { ...this.#rawBlissObj.options };
    }
    for (const axis of ['x', 'y']) {
      if (this.#rawBlissObj[axis] !== undefined) rightObj[axis] = this.#rawBlissObj[axis];
    }

    return new BlissSVGBuilder(rightObj);
  }

  /**
   * Parses a code string into exactly one group and applies option layers.
   * An omitted, empty, or whitespace-only code yields an empty group.
   *
   * An accepted arg's parse-time warnings (a misplaced option, head marker, or
   * word indicator) forward to the persistent mutation channel: they live on
   * no node, so unlike a kept UNKNOWN_CODE they never re-derive at rebuild and
   * would otherwise vanish. Forwarded last (after the opts resolve), so a
   * rejected code or bad opts leaks nothing, matching the handle family's
   * #forwardParseWarnings accept-only rule.
   * @param {string} [code]
   * @param {Object | { defaults?: Object, overrides?: Object }} [opts]
   * @returns {object} parsed group
   */
  #parseGroupWithOpts(code, opts) {
    let newGroup;
    let parseWarnings;
    if (code === undefined || code.trim() === '') {
      // "Add a group with nothing in it" is meaningful: '' is the DSL
      // counterpart of the already-valid {glyphs: []} object state.
      newGroup = { glyphs: [] };
    } else {
      const parsed = BlissParser.parse(code);
      const groupCount = parsed.groups?.length ?? 0;
      if (groupCount !== 1) {
        throw new Error(`Expected a single group, but code "${code}" produced ${groupCount} groups`);
      }
      // Document-level options have no home on a single group: the same
      // string given to the constructor would style the whole document, so
      // stripping them here would be silent loss. An empty "||" prefix sets
      // no options and stays plain content.
      if (Object.keys(parsed.options ?? {}).length > 0) {
        throw new Error(`Code "${code}" carries document-level options ("[opts]||"). Set document options on the builder input, or style the group itself ("[opts]|" in the code or the opts parameter)`);
      }
      newGroup = parsed.groups[0];
      parseWarnings = parsed._parseWarnings;
    }
    BlissSVGBuilder.#layerOptions(
      newGroup,
      opts,
      { level: 'group', notation: 'setter' },
      (warning) => this.#mutationWarnings.push(warning),
    );
    if (parseWarnings?.length) this.#mutationWarnings.push(...parseWarnings);
    return newGroup;
  }

  // --- Raw Element CRUD (no automatic space management) ---

  /**
   * Appends a raw group with no automatic space management.
   * @param {string} [code] - DSL code string; empty, whitespace-only, or omitted appends an empty group
   * @param {Object | { defaults?: Object, overrides?: Object }} [opts]
   * @returns {this}
   */
  addElement(code, opts) {
    assertCodeArg('addElement', code);
    assertOptsArg('addElement', opts);
    const newGroup = this.#parseGroupWithOpts(code, opts);
    this.#rawBlissObj.groups.push(newGroup);
    this.#rebuild();
    return this;
  }

  /**
   * Inserts a raw group at the given index with no automatic space management.
   * @param {number} index - Raw index (supports negative: -1 = before last)
   * @param {string} [code] - DSL code string; empty, whitespace-only, or omitted inserts an empty group
   * @param {Object | { defaults?: Object, overrides?: Object }} [opts]
   * @returns {this}
   */
  insertElement(index, code, opts) {
    assertCodeArg('insertElement', code);
    assertOptsArg('insertElement', opts);
    if (!Number.isInteger(index)) return this;
    const newGroup = this.#parseGroupWithOpts(code, opts);
    const groups = this.#rawBlissObj.groups;
    if (index < 0) index = groups.length + index;
    if (index < 0) index = 0;
    if (index >= groups.length) {
      groups.push(newGroup);
    } else {
      groups.splice(index, 0, newGroup);
    }
    this.#rebuild();
    return this;
  }

  /**
   * Removes the raw group at the given index (plain splice, no space cleanup).
   * @param {number} index - Raw index (supports negative: -1 = last)
   * @returns {this}
   */
  removeElement(index) {
    const groups = this.#rawBlissObj.groups;
    if (index < 0) index = groups.length + index;
    if (!Number.isInteger(index) || index < 0 || index >= groups.length) return this;
    groups.splice(index, 1);
    this.#rebuild();
    return this;
  }

  /**
   * Replaces the raw group at the given index with new content.
   * @param {number} index - Raw index (supports negative: -1 = last)
   * @param {string} [code] - DSL code string; empty, whitespace-only, or omitted swaps in an empty group
   * @param {Object | { defaults?: Object, overrides?: Object }} [opts]
   * @returns {this}
   */
  replaceElement(index, code, opts) {
    assertCodeArg('replaceElement', code);
    assertOptsArg('replaceElement', opts);
    const groups = this.#rawBlissObj.groups;
    if (index < 0) index = groups.length + index;
    if (!Number.isInteger(index) || index < 0 || index >= groups.length) return this;
    const newGroup = this.#parseGroupWithOpts(code, opts);
    groups[index] = newGroup;
    this.#rebuild();
    return this;
  }

  /**
   * Removes all content from the builder.
   * @returns {this}
   */
  clear() {
    this.#rawBlissObj.groups = [];
    this.#rebuild();
    return this;
  }

  /**
   * Sets or merges the global options, the ones `toString()` writes in the
   * `[...]||` bracket. Accepts flat options (treated as overrides) or
   * `{ defaults, overrides }`, and judges each key as the constructor's options
   * argument does, so a call stores what passing the same keys to the
   * constructor would have stored.
   *
   * @param {Object} opts - Option keys and values, or `{ defaults, overrides }`
   * @returns {this}
   */
  setOptions(opts) {
    assertOptsArg('setOptions', opts);
    BlissSVGBuilder.#layerOptions(
      this.#rawBlissObj,
      opts,
      { level: 'global', notation: 'setter' },
      (warning) => this.#mutationWarnings.push(warning),
    );
    this.#rebuild();
    return this;
  }

  /**
   * Removes global option keys. A name the library or a standard owns is
   * removed under either spelling; a name of your own is removed under exactly
   * the spelling you set it with. `x` and `y` take the composition's position
   * off, however it was written.
   *
   * @param {...string} keys - Option keys to remove
   * @returns {this}
   */
  removeOptions(...keys) {
    assertKeyArgs('removeOptions', keys);
    // The removal an element's `removeOptions` makes, on the root, whose
    // position a bracket's `[x=5]||` and every rebuild hold on its own field.
    // The bag stays when it empties, unlike an element's: a composition always
    // exports one.
    for (const key of keys) removeElementOption(this.#rawBlissObj, key);
    this.#rebuild();
    return this;
  }

  /**
   * Sets transient options on the whole SVG: values that reach the rendered
   * output and never reach `toString()` or `toJSON()`.
   *
   * Repeated calls MERGE, like `setOptions`. Use it for anything that
   * describes this view rather than the composition: a display width, a
   * highlight, an annotation the app re-applies on each render.
   *
   * `setOptions` is the saved counterpart: it changes the global options the
   * composition keeps. A transient value wins over a saved one of the same
   * key, and neither call changes what the other set.
   *
   * @param {Object} opts - Option keys and values
   * @returns {this}
   */
  setTransientOptions(opts) {
    assertOptsArg('setTransientOptions', opts);
    // #toRaw kebab-cases the keys and stringifies the values, matching how an
    // option written in a bracket arrives, and dropping object values that
    // structuredClone could not carry across a rebuild.
    const raw = BlissSVGBuilder.#toRaw(
      opts ?? {},
      (warning) => this.#mutationWarnings.push(warning),
      { level: 'global', notation: 'setter', transient: true },
    );
    this.#rawBlissObj.transientOptions = { ...(this.#rawBlissObj.transientOptions ?? {}), ...raw };
    this.#rebuild();
    return this;
  }

  /**
   * Removes transient option keys from the whole SVG. A name the library or a
   * standard owns is removed under either spelling; a name of your own is
   * removed under exactly the spelling you set it with.
   *
   * @param {...string} keys - Option keys to remove
   * @returns {this}
   */
  removeTransientOptions(...keys) {
    // Ahead of the empty-bag return, so what the call is refused for does not
    // depend on whether there happened to be anything to remove.
    assertKeyArgs('removeTransientOptions', keys);
    const bag = this.#rawBlissObj.transientOptions;
    if (!bag) return this;
    for (const key of keys) {
      deleteOptionByName(bag, key);
    }
    // Housekeeping, and deliberately unpinned for the reason the element-level
    // twin records: an empty transient bag is indistinguishable from an absent
    // one on every public surface, because transient options never serialize.
    if (Object.keys(bag).length === 0) delete this.#rawBlissObj.transientOptions;
    this.#rebuild();
    return this;
  }

  /**
   * Removes every option at every scope, the global bracket included: exactly
   * what `toString()` writes inside `[...]` brackets, so the builder afterwards
   * saves what `toString({ omitOptions: true })` saved before. A character,
   * word or composition position goes with the rest; a part's coordinates and
   * a character's kerning stay, since the string writes those outside a
   * bracket. `key`s and transient options are untouched, and a part named by a
   * definition keeps the options its definition gives it, inside the part
   * included.
   *
   * @returns {this}
   */
  clearAllOptions() {
    // The function the flagged view runs on its working copy, run here on the
    // authoring structure, so the two cannot disagree about what an option is.
    // The rebuild then applies the rule the view applies after it: a head
    // designation on a character left with nothing to write goes with it.
    BlissSVGBuilder.#clearOptionsFrom(this.#rawBlissObj, 0);
    this.#rebuild();
    return this;
  }

  #groupsCache;

  /**
   * Returns non-space group snapshots.
   * Cached and frozen.
   *
   * @returns {ElementSnapshot[]}
   */
  get groups() {
    if (!this.#groupsCache) {
      const groups = this.elements.children.filter(g =>
        g.isGroup && !g.isSpaceGroup
      );
      this.#groupsCache = Object.freeze(groups);
    }
    return this.#groupsCache;
  }

  /**
   * Returns group and glyph counts.
   *
   * @returns {{ groupCount: number, glyphCount: number }}
   */
  get stats() {
    const indices = this.#getNonSpaceGroupIndices();
    let glyphCount = 0;
    for (const gi of indices) {
      glyphCount += (this.#rawBlissObj.groups[gi].glyphs || []).length;
    }
    return { groupCount: indices.length, glyphCount };
  }

  // --- Manipulation helpers ---

  // --- Word-as-part detection ---
  // When a word definition (codeString with /) appears at the part level,
  // the parser keeps it as a single codeName. This post-parse step marks
  // those references with an error so BlissElement can emit a warning.

  /**
   * Reverse toJSON() normalization for object input, glyph level:
   * codeName → glyphCode rename, after a custom glyph that deep output names
   * by another code gets its own name back.
   * @param {Object[]} groups - Array of raw group objects
   */
  static #normalizeGlyphCodes(groups) {
    // A name reads the same way throughout one ingest, so it is parsed once.
    const readings = new Map();
    for (const group of groups) {
      if (!group.glyphs) continue;
      for (const glyph of group.glyphs) {
        const recorded = BlissSVGBuilder.#recordedGlyphCode(glyph);
        if (recorded) glyph.codeName = recorded;
        if (glyph.codeName && !glyph.glyphCode) {
          glyph.glyphCode = glyph.codeName;
          delete glyph.codeName;
        }
        // Re-derive glyph-classification metadata that toJSON() omits (it is
        // fully derived from the code, not authored). The element reads these
        // directly and they round-trip external-glyph navigation/spacing, so
        // restore them from the resolved code the same way the parser does.
        BlissSVGBuilder.#reapplyGlyphMetadata(glyph);
        BlissSVGBuilder.#buildNamedDefinition(glyph, readings);
      }
    }
  }

  // The codes a composition object was given, each X code read as the inline
  // text that means the same, as a string of code is read. Read before the
  // expansion, so only the codes the caller wrote are read: a definition's
  // code string is read into parts as the DSL reads it.
  static #normalizeAuthoredPartCodes(groups) {
    if (!groups) return;
    for (const group of groups) {
      if (!group.glyphs) continue;
      for (const glyph of group.glyphs) {
        if (!glyph.parts) {
          BlissSVGBuilder.#nameByText(glyph);
          continue;
        }
        BlissSVGBuilder.#dropLetterName(glyph);
        BlissSVGBuilder.#normalizePartCodes(glyph.parts);
      }
      group.glyphs = group.glyphs.flatMap((glyph) => BlissSVGBuilder.#lettersOfTextCharacter(glyph));
    }
  }

  // A character of a composition object, with its inline texts read as a
  // string reads them. One whose only part is a whole text of several
  // built-in letters (what a build that kept a text in one character saved)
  // is the characters a string makes of that text, one for each letter: the
  // first is the character as it stands, holding the first letter, and each
  // later one takes its options less what names or places one thing, on the
  // character and on the part. An x stays on the first letter and a y goes
  // on every letter, so the block moves; a head designation goes on the last
  // letter. Any other character is returned as it stands, with each text
  // that is a word where it stands in a part refused as a written one is. A
  // character that names a code is no text written alone, so its text is a
  // part of what the code draws, and is judged as one. A text that states a
  // refusal was refused as a part (`;!AB!`), and is no text written alone
  // either: it stays the one refused part it was saved as.
  static #lettersOfTextCharacter(glyph) {
    const parts = glyph.parts ?? [];
    const [part] = parts;
    const standsAlone = parts.length === 1 && part.codeName === TEXT_PART_CODE
      && part.error === undefined && part.errorCode === undefined
      && glyph.codeName === undefined && glyph.glyphCode === undefined;
    const letters = standsAlone ? lettersOf(part.text) : [];
    if (letters.length < 2) {
      BlissSVGBuilder.#refuseWordTexts(parts, 0);
      return [glyph];
    }
    // What a later letter takes of the character or of its part: the options
    // that go on every letter, and the y its position reads as, an option
    // over the field as where the position is read. The y is handed over as
    // the number it reads as and nothing else of it, so what a position
    // reports is reported for the first letter alone.
    const laterOf = (node) => {
      const later = {};
      const { y: _written, ...options } = withoutFirstLetterOptions(node.options) ?? {};
      if (Object.keys(options).length > 0) later.options = options;
      const transient = withoutFirstLetterOptions(node.transientOptions);
      if (transient && Object.keys(transient).length > 0) later.transientOptions = transient;
      const y = [node.options?.y, node.y].map(writtenNumber).find(Number.isFinite);
      if (y !== undefined) later.y = y;
      return later;
    };
    const head = glyph.isHeadGlyph;
    delete glyph.isHeadGlyph;
    const characters = letters.map((letter, index) => {
      if (index === 0) {
        part.text = letter;
        return glyph;
      }
      return { ...laterOf(glyph), parts: [{ codeName: TEXT_PART_CODE, text: letter, ...laterOf(part) }] };
    });
    if (head !== undefined) characters.at(-1).isHeadGlyph = head;
    return characters;
  }

  // A character an object names by an X code is named as an older save names
  // a letter. A letter has no code name, and the parts say what the character
  // draws, so the name is dropped. A character with no parts keeps its name,
  // to be reported as any name with nothing to draw is.
  static #dropLetterName(glyph) {
    for (const field of ['codeName', 'glyphCode']) {
      if (textOfXCode(glyph[field]) !== null) delete glyph[field];
    }
  }

  // A character an object names by an X code and gives no parts is named by
  // the text the code spells. It draws nothing, as any name with no parts,
  // and no save of it writes an X code.
  static #nameByText(glyph) {
    for (const field of ['codeName', 'glyphCode']) {
      const text = textOfXCode(glyph[field]);
      if (text !== null) glyph[field] = `!${text}!`;
    }
  }

  // Each inline text among `parts` that is a word where it stands, refused:
  // a part is ink inside one character, and a text of several letters is a
  // word.
  static #refuseWordTexts(parts, depth) {
    for (const [index, part] of parts.entries()) {
      if (part.codeName === TEXT_PART_CODE && textIsWordInPart(part.text)) {
        refuseTextAsWord(part);
      }
      if (part.parts) BlissSVGBuilder.#refuseWordTexts(part.parts, depth + 1);
    }
  }

  // The custom glyph a deep JSON names by another code, read back from the name
  // recorded beside it. Deep output writes such a glyph by the code it draws, or
  // by none where no one code draws it, and a word's head is chosen by that
  // code, so read back under it the glyph could stop heading the word it headed
  // (merge() re-ingests deep output). The record is a name kept through edits,
  // so it is believed only while it still describes the character: published
  // whole (an edit that recomposes a character clears that with its code) and
  // holding, first, the one part the named glyph is.
  static #recordedGlyphCode(glyph) {
    if (glyph.isBlissGlyph !== true) return undefined;
    const code = lookupEffectiveDefinition(glyph._aliasCodeName, blissElementDefinitions)?.glyphCode;
    return BlissSVGBuilder.#isPartNamed(glyph.parts?.[0], code) ? code : undefined;
  }

  // Whether `part` is the one part a glyph named `code` is: named by it, or
  // holding the code it resolved to with the name recorded beside it.
  static #isPartNamed(part, code) {
    return part?.codeName === code || part?._aliasCodeName === code;
  }

  // A character an object names by a custom definition, built as the DSL
  // builds the name written alone, so the two routes hold the same tree. A
  // typed glyph or shape is one part named after it, holding what it draws and
  // carrying its options: where the object's parts begin with exactly what the
  // definition draws, those parts are that one part, and the parts after them
  // stay, appended. A shape has no code of its own, so its character keeps the
  // name only as the record the DSL keeps. A bare alias is shorthand for the
  // parts it draws, so where the object's parts begin with those, each gets the
  // alias's options under its own. Parts that are not what the definition
  // draws are left as written: the name brings nothing to parts it does not
  // describe, and a `preserve` save spells them out. An object already holding
  // the named part needs nothing, since the expansion of its parts gave that
  // part what the definition brings.
  //
  // It is the reading a `preserve` save judges a kept name by, so a save keeps
  // a name only while its reload would bring back nothing the element lacks.
  // Only a defined name is read: a code the registry does not hold is not a
  // name, and reading it as DSL would turn a codeName holding bracket text into
  // options. Object ingest only; a rebuild doing it again would bring back what
  // an edit removed.
  static #buildNamedDefinition(glyph, readings) {
    const code = glyph.glyphCode;
    if (!code || builtInCodes.has(code) || !Object.hasOwn(blissElementDefinitions, code)) return;
    const definition = blissElementDefinitions[code];
    const reading = typeof definition.codeString === 'string'
      ? BlissSVGBuilder.#readingOf(code, 'glyph', readings) : null;
    if (!reading) return;
    const parts = glyph.parts ?? [];
    if (BlissSVGBuilder.#isBareAliasDefinition(definition)) {
      const drawn = reading.parts.every((part, i) => parts[i] !== undefined
        && BlissSVGBuilder.#drawnCode(parts[i].codeName) === BlissSVGBuilder.#drawnCode(part.codeName)
        && parts[i].x === part.x && parts[i].y === part.y);
      if (!drawn) return;
      reading.parts.forEach((part, i) => {
        if (part.options) parts[i].options = { ...part.options, ...parts[i].options };
      });
      return;
    }
    // The part the definition is, and what it draws: the parts it holds, or
    // the one code a rename resolved it to. The parts it takes the place of
    // become that part, so it answers to the key the first of them was given.
    // Each key goes where it was written, beside the part or in its options,
    // so the part is named exactly as that first part would have been: by the
    // rule every element is named by, which reads a key in the options as its
    // text, over the one beside it, and refuses it written bare.
    const [own] = reading.parts;
    const contents = own.parts ?? [own.text === undefined ? { codeName: own.codeName } : { text: own.text }];
    const named = BlissSVGBuilder.#isPartNamed(parts[0], code);
    if (!named && !BlissSVGBuilder.#startsWithParts(parts, contents)) return;
    if (!named) {
      const part = structuredClone(own);
      const keyed = parts.slice(0, contents.length).find((p) => (p.key ?? p.options?.key) !== undefined);
      if (keyed?.key !== undefined) part.key = keyed.key;
      if (keyed?.options?.key !== undefined) part.options = { ...part.options, key: keyed.options.key };
      glyph.parts = [part, ...parts.slice(contents.length)];
    }
    if (definition.isShape) {
      delete glyph.glyphCode;
      glyph._aliasCodeName = code;
    }
  }

  // A part written the way a save writes an inline text: its text and no code
  // name. Inside the tree it carries the library's own code name for it.
  static #holdsInlineText(part) {
    return part.codeName === undefined && typeof part.text === 'string' && fitsShortForm('text', part.text);
  }

  // A character whose first part is an inline text, in the tree or as a save
  // writes it.
  static #isTextCharacter(glyph) {
    const first = glyph.parts?.[0];
    return first !== undefined && (first.codeName === TEXT_PART_CODE || BlissSVGBuilder.#holdsInlineText(first));
  }

  // Each part that is an inline text given the library's own code name for
  // one: a part written as a save writes a text, and a part named by an X
  // code, which is the text of its letters. A refusal saved on an X code was
  // of that code as its library read it, so it is not read back: the text is
  // judged where it stands (#refuseWordTexts).
  //
  // A name that starts with the mark of an inline text is no code a string
  // can hold: written out, the mark opens a text, which can run on into what
  // is written after it. An object writes a text as `{ text }`, so such a
  // name is the token that is no code, as a string's `!abc` is, and fails its
  // character the same way. A definition under such a name draws, and a part
  // that holds parts of its own is read by them under any name, so both are
  // left as they are.
  static #normalizePartCodes(parts) {
    for (const part of parts) {
      const named = textOfXCode(part.codeName);
      if (named !== null) {
        part.codeName = TEXT_PART_CODE;
        part.text = named;
        for (const verdict of ['error', 'errorCode', 'errorSource']) delete part[verdict];
      } else if (BlissSVGBuilder.#holdsInlineText(part)) {
        part.codeName = TEXT_PART_CODE;
      } else if (typeof part.codeName === 'string' && part.codeName.startsWith('!')
          && !Object.hasOwn(blissElementDefinitions, part.codeName) && !(part.parts?.length > 0)) {
        part.error = `Invalid format: ${part.codeName}`;
        part.errorSource = part.codeName;
        delete part.codeName;
      }
      if (part.parts) BlissSVGBuilder.#normalizePartCodes(part.parts);
    }
  }

  /**
   * Normalize a degenerate partless glyph node from object input to the
   * first-class empty glyph. A glyph with no `parts` array and no code identity
   * has no renderable content, but the element layer treats a partless glyph as
   * a glyph-that-IS-one-part shorthand and wraps it, so `{}` became a failed
   * part that warned UNKNOWN_CODE and reserved a phantom advance while
   * `toString()` omitted it (svg round-trip false). Setting `parts: []` makes it
   * render invisibly and match its omitting serialization, exactly like a
   * `{ parts: [] }` node. Options and key survive (an `{ options: {...} }` node
   * becomes an options-carrying empty glyph). Object input only; the DSL never
   * produces a partless glyph node. Must run AFTER `#normalizeGlyphCodes`, which
   * renames the code identity to `glyphCode`, so a `{ codeName: 'B291' }`
   * shorthand keeps its identity and still renders (its `glyphCode` is set here).
   */
  static #normalizePartlessGlyphs(groups) {
    for (const group of groups) {
      if (!group.glyphs) continue;
      for (const glyph of group.glyphs) {
        if (!glyph.parts && !glyph.glyphCode) {
          glyph.parts = [];
        }
      }
    }
  }

  // Re-derive glyph-classification metadata (isBlissGlyph / isExternalGlyph /
  // char / kerningRules / shrinksPrecedingWordSpace) from a glyph's resolved
  // glyphCode. toJSON() omits these (they are pure derived data, not authored
  // composition), so object input must restore them like the parser does on
  // string input: a registered code takes its identity from its definition
  // and its layout data as the parser reads them (layoutDefinitionOf), so a
  // name drawing one character is spaced as that character. A composite (no
  // glyphCode) carries no glyph-level identity.
  static #reapplyGlyphMetadata(glyph) {
    const code = glyph.glyphCode;
    // A character whose first part is an inline text has no code of its own:
    // it takes what the parser gives one (an external glyph, and for one
    // built-in letter the letter and its kerning table), and nothing the
    // object wrote beside it. A save of an older library wrote that data
    // there, and it is derived from the letter, so it is derived again.
    if (!code && BlissSVGBuilder.#isTextCharacter(glyph)) {
      for (const derived of ['isExternalGlyph', 'char', 'kerningRules', 'shrinksPrecedingWordSpace']) delete glyph[derived];
      giveLetterData(glyph, () => true);
    }
    if (!code) return;
    const def = Object.hasOwn(blissElementDefinitions, code) ? blissElementDefinitions[code] : undefined;
    if (def) {
      if (def.isBlissGlyph) glyph.isBlissGlyph = true;
      const layout = layoutDefinitionOf(code, blissElementDefinitions);
      if (layout.isExternalGlyph) glyph.isExternalGlyph = true;
      if (typeof layout.char === 'string') glyph.char = layout.char;
      if (layout.kerningRules) glyph.kerningRules = layout.kerningRules;
      if (layout.shrinksPrecedingWordSpace === true) glyph.shrinksPrecedingWordSpace = true;
    }
  }

  /**
   * Walk a raw parsed structure and flag any word-as-part references.
   * @param {Object} rawObj - Raw parsed blissObj with groups/glyphs/parts
   */
  static #flagWordParts(rawObj) {
    if (!rawObj.groups) return;
    for (const group of rawObj.groups) {
      if (!group.glyphs) continue;
      for (const glyph of group.glyphs) {
        if (!glyph.parts) continue;
        glyph.parts = BlissSVGBuilder.#flagWordPartsInArray(glyph.parts);
      }
    }
  }

  /**
   * Flag word-definition parts with an error. Recurses into nested parts.
   */
  static #flagWordPartsInArray(parts) {
    const result = [];
    for (const part of parts) {
      const def = blissElementDefinitions[part.codeName];
      // A `/` in a caption block is content, and makes no word.
      if (def?.codeString && judgedCodeString(def.codeString).includes('/')) {
        part.error = `"${part.codeName}" is a word and cannot be composed with ;`;
        part.errorCode = 'WORD_AS_PART';
        result.push(part);
      } else {
        if (part.parts) {
          part.parts = BlissSVGBuilder.#flagWordPartsInArray(part.parts);
        }
        result.push(part);
      }
    }
    return result;
  }

  // Content-vs-whitespace classification: only TSP/QSP are spaces (the canonical
  // set, shared with the element snapshot and toString via isSpaceGlyph). ZSA is
  // an inkless positionable shape that counts, navigates, and serializes as
  // content; SP is a parser-internal placeholder that never reaches a real tree.
  // Drives group counting, navigation, word-splitting, and adjacent-space merges.
  /** Returns true if a raw glyph node is a space glyph (one space-code part) */
  static #isSpaceGlyphNode(glyph) {
    return glyph.parts?.length === 1 && isSpaceGlyph(glyph.parts[0].codeName);
  }

  /** Returns true if a raw group is a space group */
  static #isRawSpaceGroup(group) {
    if (!group.glyphs || group.glyphs.length === 0) return false;
    return group.glyphs.every(g => BlissSVGBuilder.#isSpaceGlyphNode(g));
  }

  // Head / word-indicator eligibility is BROADER than space classification: a
  // ZSA counts as content but, like a space, can never be a word's head or carry
  // a ;; overlay (the frozen parser's isSpacePart = {TSP,QSP,ZSA} rejects both).
  // The rebuild normalizer strips a head/overlay a mutation or object input left
  // on one so the tree stays reparse-valid.
  static #NON_HEAD_MARKER_CODES = new Set(['TSP', 'QSP', 'ZSA']);

  /** Returns true if a raw glyph node cannot be a word head (space or anchor). */
  static #isNonHeadMarkerNode(glyph) {
    return glyph.parts?.length === 1 && BlissSVGBuilder.#NON_HEAD_MARKER_CODES.has(glyph.parts[0].codeName);
  }

  /** Returns true if every glyph in a group is a non-head marker. */
  static #isNonHeadMarkerGroup(group) {
    return group.glyphs?.length > 0 && group.glyphs.every(g => BlissSVGBuilder.#isNonHeadMarkerNode(g));
  }

  /**
   * Removes every option from a space's options object and returns the `k=v`
   * entries that were dropped, as the author wrote them. Only the runtime key
   * is spared: it is identity, re-assigned each rebuild, not a decoration.
   * Kerning goes too, since it is the gap before a character; a value held
   * under the numeric key the layout reads is quoted in the spelling a bracket
   * carries. Mutates `options` in place; taking an emptied bag away is the
   * caller's, since only the caller knows whether anything else is still to
   * come out of it.
   */
  static #dropSpaceOptionEntries(options) {
    if (!options) return [];
    const keys = Object.keys(options).filter(k => k !== 'key');
    const entries = keys.map((k) => {
      const name = Object.hasOwn(KERNING_OPTION_KEYS, k) ? camelToKebab(k) : k;
      return options[k] === true ? name : `${name}=${options[k]}`;
    });
    for (const k of keys) delete options[k];
    return entries;
  }

  /**
   * Everything a space at word or character scope was decorated with, in one
   * `[k=v;…]` text, taken off both spellings a decoration can arrive in: the
   * options bag and the promoted position field. Returns null when there was
   * nothing to drop. Mutates `node` in place.
   *
   * One written decoration is one report, so the two channels share a
   * representation instead of each raising its own: `[x=5;color=red]TSP` is one
   * bracket the author typed, and splitting it in half because the position
   * travels on a different channel would describe our storage rather than their
   * input. The position leads, the slot the serializer gives it, so the text
   * quoted back is the text the serializer would have written.
   *
   * A word and a character have no `:x,y` suffix, which is why this reports the
   * option spelling while the part arm reports a coordinate: each level is
   * quoted back in a spelling that level actually has.
   */
  static #dropSpaceDecorations(node) {
    const entries = [];
    for (const axis of ['x', 'y']) {
      if (node[axis] === undefined) continue;
      entries.push(`${axis}=${node[axis]}`);
      delete node[axis];
    }
    entries.push(...BlissSVGBuilder.#dropSpaceOptionEntries(node.options));
    if (node.options && Object.keys(node.options).length === 0) delete node.options;
    return entries.length ? `[${entries.join(';')}]` : null;
  }

  /**
   * Spells a part position the way the model holds it: one slot per axis the
   * author wrote, and no suffix at all when neither was. `:x,y`, `:x` (the
   * shorter spelling of `:x,`), `:,y`, or ''.
   *
   * Every place in this class that names a position in text shares this,
   * because they are all read back as DSL: the serializer's output is
   * reparsed, the canonical token is compared against a codeString a human
   * wrote, and a warning's `source` is the author's own text quoted back.
   * Filling an unwritten axis with a `0` states a position nobody asked for,
   * which on an indicator is a different picture and in a warning is a
   * different input than the one that failed.
   *
   * `BlissElement.toString()` is a second, older serializer that still spells
   * the padded pair. It is deliberately not counted above: it is internal, on
   * no exported path, so nothing it writes reaches a saved composition.
   */
  static #positionSuffix(x, y) {
    if (x !== undefined && y !== undefined) return `:${x},${y}`;
    if (x !== undefined) return `:${x}`;
    if (y !== undefined) return `:,${y}`;
    return '';
  }

  // A part as it was written, for the source of a report about it: a part
  // read through a name is written as that name, with the position written
  // where it was used rather than the one its links add (#positionAtUse).
  // Where an edit took off an axis the name places, no use of the name draws
  // the part, so it is written as the code drawn, where it is drawn, as the
  // save writes it.
  static #writtenTextOf(part) {
    const used = BlissSVGBuilder.#positionAtUse(part);
    if (used === null) return `${part.codeName}${BlissSVGBuilder.#positionSuffix(part.x, part.y)}`;
    return `${part._aliasCodeName ?? part.codeName}${BlissSVGBuilder.#positionSuffix(used.x, used.y)}`;
  }

  /**
   * Creates the space an API edit puts between words. It is marked to take
   * its position's default, the space a `//` there reads as, which the rebuild
   * settles against the word after it (#normalizeSpaceInvariant), so it saves
   * as `//`.
   */
  static #makeSpaceGroup() {
    return { glyphs: [{ parts: [{ codeName: 'TSP', _fromSP: true }] }] };
  }

  /** Internal: removes a glyph group and its adjacent space from groups array */
  #removeGlyphGroup(obj, groupIndex) {
    const groups = obj.groups;
    // Determine which space group to also remove
    const prevIsSpace = groupIndex > 0 && BlissSVGBuilder.#isRawSpaceGroup(groups[groupIndex - 1]);
    const nextIsSpace = groupIndex < groups.length - 1 && BlissSVGBuilder.#isRawSpaceGroup(groups[groupIndex + 1]);

    if (prevIsSpace) {
      // Remove space before + the word
      groups.splice(groupIndex - 1, 2);
    } else if (nextIsSpace) {
      // Remove the word + space after
      groups.splice(groupIndex, 2);
    } else {
      // No adjacent space, just remove the word
      groups.splice(groupIndex, 1);
    }
    return obj;
  }

  /**
   * Returns a portable DSL string. Custom codes are decomposed to built-in
   * codes by default. `preserve` keeps a custom name that stands for a
   * single glyph, indicator, or shape: every typed definition (whatever its
   * anatomy) and every bare alias of one existing code, with or without a
   * position; multi-code shorthand always serializes expanded.
   *
   * @param {Object} [options]
   * @param {boolean} [options.preserve=false] - Keep custom glyph/shape code names
   * @param {boolean} [options.flattenIndicators=false] - Collapse word-level (`;;`) indicators onto the head as character-level `;`
   * @param {boolean} [options.omitOptions=false] - Leave out every option bracket, at every scope; part coordinates and kerning stay
   * @returns {string}
   */
  toString(options = {}) {
    // toString always needs nested parts so serializeParts can decompose
    // custom codes. The string output itself stays flat (;-delimited).
    const obj = this.#composition({
      preserve: options.preserve,
      deep: true,
      flattenIndicators: options.flattenIndicators,
      omitOptions: options.omitOptions,
    }, true);

    const GLYPH_INTERNAL_KEYS = new Set(['relativeKerning', 'absoluteKerning']);
    // A code reads the same way throughout one save, so it is parsed once.
    const readings = new Map();

    // Where the save writes a custom part by its name rather than spelling it
    // out. Only `preserve` keeps a name, and only one the reload reads back as
    // the same part. A BASE-slot bare alias with `;`-siblings is spelled out:
    // a bare-alias base drops its appended parts on reparse (strict
    // separation), so writing the name would shed the siblings, while a typed
    // base dumb-appends and keeps its name. A name that no longer carries what
    // it supplies is spelled out too. A name the save restored was judged where
    // it was restored, against the reading its spelling reloads as.
    const keepsName = (part, partIndex, parts) => {
      if (!options.preserve) return false;
      const isBareAliasBase = partIndex === 0 && parts.length > 1
        && BlissSVGBuilder.#isBareAliasDefinition(blissElementDefinitions[part.codeName]);
      return !isBareAliasBase && (part._aliasCodeName === part.codeName
        || BlissSVGBuilder.#keepsNamedOptions(part, part.codeName, 'part', readings));
    };

    // What a part's code brings by its definition, which the string does not
    // repeat. A character's one part written by the name it records brings
    // what the name gives the part of a character written alone: read back
    // alone, the name brings it to the part directly; behind a part bracket,
    // read in a slot, the same, through every link it renames. Any other part
    // is read in a `;` slot.
    const lookOf = (part, parts) => (parts.length === 1 && part.codeName === part._aliasCodeName
      ? BlissSVGBuilder.#loneLookOf(part.codeName, readings)
      : BlissSVGBuilder.#ownLookOf(part.codeName, readings));

    // A part drawn as an indicator by its flag alone, its code's definition
    // being none: a typed indicator renaming one plain shape is stored as that
    // shape. The string has no spelling for the flag, so a reload reads the
    // part as plain ink, which the save writes where it was drawn wherever a
    // position can draw it there. The JSON keeps the flag, and its reload lays
    // the part out as an indicator.
    const losesIndicator = (part) => part.isIndicator === true
      && blissElementDefinitions[part.codeName]?.isIndicator !== true;

    // A part's options as the `[opts]>` written before it, less the look a
    // code the string can only name draws with by its own name; empty where
    // nothing is left to write.
    const partBracketOf = (part, parts) => {
      const bracket = serializeOptions(
        BlissSVGBuilder.#withoutLook(part.options, part.options && lookOf(part, parts)));
      return bracket ? `${bracket}>` : '';
    };

    // The `;;` codes of the word being written, where they are written
    // otherwise than stored: spelled out, or moved by placing its head's parts
    // (#writtenParts). Set while the head is serialized.
    let placedWordCodes = null;

    // Serialize parts with ; delimiter and :x,y positions, each custom part
    // spelled out unless the save keeps its name, and each written part placed
    // where it was drawn. A spelled-out part's option is written before EACH
    // part it spells out into (`[opts]>B291;[opts]>C8`), since `[opts]>` binds
    // to one code: render applied it to the whole `;`-character, and per-part
    // emission computes to the same ink. `overlay` is the word's `;;` overlay
    // where these are its head's parts.
    function serializeParts(parts, overlay = null) {
      const written = BlissSVGBuilder.#writtenParts(parts, keepsName, readings, overlay, !options.preserve, losesIndicator);
      if (written.codes) placedWordCodes = written.codes;
      return written.parts.map((part) => {
        // An invalid part (no codeName, e.g. the `!B81` in `B291;[x=2]>!B81`)
        // must not let a coordinate suffix or `[opts]>` prefix decorate it into
        // a truthy literal-`undefined` string; drop it before decoration. It
        // already warned UNKNOWN_CODE at parse.
        if (!part.codeName) return '';
        // An inline text is written between its marks.
        let str = part.codeName === TEXT_PART_CODE ? `!${part.text}!` : part.codeName;
        // A part's position has two spellings that address the same level, the
        // `[x=N;y=M]>` option and the `:x,y` suffix, so the output settles on
        // one: the coordinate, which a part written without an option already
        // uses. The option bracket below keeps every other key, and needs
        // nothing to hold an axis back, because the promotion that gives the
        // coordinate its value takes the axis out of the bag in the same step.
        // (Canonicalize within a level, preserve across levels: a glyph, a word
        // and the composition have no coordinate spelling of their own, so a
        // position at those levels stays a bracket.)
        str += BlissSVGBuilder.#positionSuffix(part.x, part.y);
        return partBracketOf(part, parts) + str;
      })
        // Drop empty entries (invalid parts dropped by the codeName guard above,
        // or an inner decomposition that emitted nothing) so no dangling `;`
        // appears and toString round-trips. (Strict Indicator Separation
        // surfaced this; the empty-separator artifact predates it.)
        .filter(Boolean)
        .join(';');
    }

    // Under preserve, a custom glyph is written by its parts, so its name is
    // kept exactly where the part named by it is kept. A typed definition
    // written alone is one part named after it, written by its name while it
    // carries what the name supplies (`NAME`), with a change made to it beside
    // the name (`[color=red]>NAME`, `NAME:3,4`), and with any part added
    // beside it as that part stands (`NAME;B81`, `NAME;B86:0,0`), flattened
    // indicators included. Each of those reloads to the drawing the builder
    // shows, and a part the glyph lost never comes back with a name. A name
    // whose definition holds no code string is written as it stands.
    function serializeCustomGlyph(glyph, overlay) {
      const def = blissElementDefinitions[glyph.codeName];
      return def?.codeString && glyph.parts ? serializeParts(glyph.parts, overlay) : glyph.codeName;
    }

    // Serialize a glyph: B-codes emit their code, compositions emit parts.
    // Custom glyphs are decomposed to their codeString unless preserve is set.
    // Returns an array (kerning codes are emitted as separate entries).
    // `overlay` is the word's `;;` overlay where the glyph is its head.
    function serializeGlyph(glyph, overlay = null) {
      const result = [];

      // Emit kerning as separate RK/AK codes before the glyph
      if (glyph.options?.relativeKerning !== undefined) {
        result.push(`RK:${glyph.options.relativeKerning}`);
      }
      if (glyph.options?.absoluteKerning !== undefined) {
        result.push(`AK:${glyph.options.absoluteKerning}`);
      }

      // Build the glyph code string
      let code;
      if (glyph.isBlissGlyph && glyph.codeName) {
        // Decompose custom glyphs (non-built-in) to portable output, from the
        // glyph's parts, which have the correct positions. A partless one has
        // nothing to decompose: toJSON names a custom glyph whose definition
        // has a code string by the built-in that code string resolves to, or
        // leaves it unnamed, so no definition text is ever copied from here.
        if (!options.preserve && !builtInCodes.has(glyph.codeName)) {
          if (glyph.parts) code = serializeParts(glyph.parts, overlay);
        } else if (options.preserve && !builtInCodes.has(glyph.codeName)) {
          code = serializeCustomGlyph(glyph, overlay);
        }
        if (!code) {
          // A built-in glyph can re-acquire identity while its parts still hold
          // detail the bare code would drop: a sole part with a relocation
          // offset and/or a part-level option (e.g. clearIndicators on
          // `[color=red]>B291:2,3;B86` restores codeName 'B291' but parts[0]
          // keeps x/y + options), or an applied indicator part beyond the bare
          // identity (a base-only custom glyph whose codeName collapsed to its
          // built-in base after `applyIndicators`). Route any non-empty parts
          // through serializeParts so all of them round-trip. No UNMODIFIED
          // built-in reaches here multi-part (its snapshot part is a single
          // self-reference), so this never over-decomposes a plain composite.
          code = glyph.parts?.length
            ? serializeParts(glyph.parts, overlay)
            : glyph.codeName;
        }
      } else if (glyph.parts) {
        code = serializeParts(glyph.parts, overlay);
      } else {
        code = glyph.codeName || '';
      }

      // Written-name consult: whatever route
      // computed `code`, a glyph that is a clean instance of a recorded
      // definition emits the written name. The recording rides the glyph
      // (parser stamp, kept in deep output); object input may carry the
      // name as a glyph-level codeName instead. A diverged glyph never
      // matches the anatomy, so the route's own output stands ('MYGL1;B81'
      // stays a typed delta: a `;`-part on a bare-alias base drops on
      // reparse).
      if (options.preserve) {
        const name = glyph._aliasCodeName
          ?? (!glyph.isBlissGlyph && glyph.codeName && !builtInCodes.has(glyph.codeName)
              ? glyph.codeName : null);
        const written = name
          ? BlissSVGBuilder.#preservedWrittenName(name, glyph, readings)
          : null;
        if (written) code = written;
      }

      // A character whose first part is refused where it stands (a word in
      // a part slot, a code nothing defines) was read behind a `;`. Written
      // without it, some of those read as something else: a text or the
      // name of a word as the word, drawn, a kerning marker as kerning. Such
      // a character keeps the `;` in every save, so the save reloads
      // refused. Only a refused part is asked, since answering takes two
      // builders.
      const [firstPart] = glyph.parts ?? [];
      if (firstPart && BlissSVGBuilder.#isRefusedPart(firstPart)
          && !BlissSVGBuilder.#reloadsAloneAsInSlot(code, readings)) {
        code = `;${code}`;
      }

      // A character whose one part is a name read in a `;` slot, written as
      // that name and nothing more, reads back as the name standing alone.
      // Where the name is shorthand for several codes, the character's parts
      // where it stands alone but one part holding them in a slot, the two
      // can draw differently, so the empty base keeps the part in its slot.
      if (options.preserve && glyph.parts?.length === 1) {
        const [part] = glyph.parts;
        const inSlot = part._aliasCodeName === undefined || part._aliasCodeName !== glyph._aliasCodeName;
        if (inSlot && code === part.codeName && !builtInCodes.has(code) && !part.errorCode
            && !BlissSVGBuilder.#readsAloneAsInSlot(code, readings)) {
          code = `;${code}`;
        }
      }

      // Prefix glyph-level options (skip internal kerning keys), as they stand:
      // the look a code the string can only name draws with sits on its part,
      // never on the character, so there is none here to leave out.
      const optPrefix = serializeOptionsWithPosition(glyph, GLYPH_INTERNAL_KEYS);
      // A character with no token of its own (an empty one) is written `[]`
      // after its kerning markers, so a reload hands the kerning back to the
      // slot rather than to the character after it.
      const token = optPrefix + code || (glyphHoldsKerning(glyph) ? '[]' : '');
      result.push(token);
      const letter = writtenLetterOf(glyph, token);
      if (letter) letterTokens.set(result, letter);
      return result;
    }

    // What the token of a letter character says where neighbouring letters
    // are written as one text, by the segments the character was written as.
    const letterTokens = new WeakMap();

    // A character that is one text and nothing more, written as that text:
    // the token, what it writes before and after the text, and whether it
    // can stand in a text of several letters. Written once before such a
    // text, a bracket and a position give each later letter everything but
    // what names or places one thing, so a letter stands in one only where
    // its own token writes nothing of that kind. A character written any
    // other way (by a name a save keeps, with a part placed where it was
    // drawn) is no letter here, and is written apart. Whether the text is
    // one letter is not asked here: a run is written as one text only where
    // it reads back as the texts it was joined from (readsBackAs).
    function writtenLetterOf(glyph, token) {
      const part = glyph.parts?.length === 1 ? glyph.parts[0] : undefined;
      if (part?.codeName !== TEXT_PART_CODE) return null;
      const writtenAround = (character, textPart, x) => ({
        before: serializeOptionsWithPosition(character, GLYPH_INTERNAL_KEYS) + partBracketOf(textPart, glyph.parts),
        after: BlissSVGBuilder.#positionSuffix(x, textPart.y),
      });
      const own = writtenAround(glyph, part, part.x);
      if (token !== `${own.before}!${part.text}!${own.after}`) return null;
      const repeated = writtenAround(
        { y: glyph.y, options: withoutFirstLetterOptions(glyph.options) },
        { ...part, options: withoutFirstLetterOptions(part.options) },
        undefined,
      );
      return { token, text: part.text, ...own, joins: repeated.before === own.before && repeated.after === own.after };
    }

    // Whether `letters` written as one text read back as exactly those
    // letters: the text closes where it is meant to, no two of them join
    // into one letter, and each has a built-in shape. Both lists spell the
    // same text, so the first is the second where each letter read is the
    // one written in its place.
    const readsBackAs = (letters) => {
      const text = letters.join('');
      const read = fitsShortForm('text', text) ? lettersOf(text) : null;
      return read !== null && read.every((letter, index) => letter === letters[index]);
    };

    // The texts a run of letters is written as: one wherever it reads back
    // as those letters, else the longest stretches that do, taken in order.
    const textsOfLetters = (letters) => {
      if (readsBackAs(letters)) return [letters];
      const stretches = [];
      for (const letter of letters) {
        const stretch = stretches.at(-1);
        if (stretch && readsBackAs([...stretch, letter])) stretch.push(letter);
        else stretches.push([letter]);
      }
      return stretches;
    };

    // The segments of a word's characters with neighbouring letters written
    // as one text. A run takes the letters that write the same bracket and
    // position, neither holding what stays on a first letter. A letter with
    // a kerning marker can only start a run, since the marker is written
    // before the text, and the head can only end one, since its mark is
    // written after it. A character that writes nothing stands between no
    // two letters.
    const withLettersJoined = (glyphArrays) => {
      const segments = [];
      let run = null;
      const endRun = (mark = '') => {
        if (!run) return;
        const texts = textsOfLetters(run.letters).map((letters) => `${run.before}!${letters.join('')}!${run.after}`);
        texts[texts.length - 1] += mark;
        segments.push(...texts);
        run = null;
      };
      for (const glyphSegments of glyphArrays) {
        const written = glyphSegments.filter(Boolean);
        if (written.length === 0) continue;
        const letter = letterTokens.get(glyphSegments);
        if (!letter?.joins) {
          endRun();
          segments.push(...written);
          continue;
        }
        // Only the head mark is ever added to a token once it is written.
        const isHead = glyphSegments.at(-1) !== letter.token;
        const markers = written.slice(0, -1);
        if (run && (markers.length > 0 || run.before !== letter.before || run.after !== letter.after)) endRun();
        if (!run) {
          segments.push(...markers);
          run = { before: letter.before, after: letter.after, letters: [] };
        }
        run.letters.push(letter.text);
        if (isHead) endRun('^');
      }
      endRun();
      return segments;
    };

    // Check if a group is a space (TSP or QSP). ZSA is content: it serializes as
    // its own code, not a slash, so a standalone ZSA round-trips faithfully.
    function isSpaceGroup(group) {
      if (!group.glyphs || group.glyphs.length === 0) return false;
      return group.glyphs.every(g =>
        g.parts?.length === 1 && isSpaceGlyph(g.parts[0].codeName)
      );
    }

    const segments = [];
    // Space groups and bare content-empty groups coalesce into maximal runs so
    // serialized spacing always matches rendered spacing; bare empty groups
    // contribute no units and never split a run.
    let spaceRun = null;
    // A reload reads a run against the word written after it, so the run is
    // spelled against that word as the reload reads it, read back as written.
    // The written word can read otherwise than the stored one: a definition
    // that pulls in the word space on a drawing whose own code does not is
    // written as that code, and a character the builder does not count as
    // punctuation can be written as a code that is. A word longer than a
    // reload reads is never read back, so it is judged as the builder stores
    // its `characters`, less those written as nothing. Each written word is
    // read back once per save.
    const writtenDefaults = new Map();
    const defaultSpaceBefore = (text, characters) => {
      if (text.length > MAX_INPUT_LENGTH) return BlissSVGBuilder.#defaultSpaceBefore(characters);
      if (!writtenDefaults.has(text)) writtenDefaults.set(text, BlissSVGBuilder.#defaultSpaceBeforeWritten(text));
      return writtenDefaults.get(text);
    };
    const spellRun = (run, defaultCode) => {
      // Each space is spelled on its own: a bare separator where it matches
      // the word's default, its explicit code where it diverges. N default
      // spaces are therefore still N+1 slashes and an all-divergent run is
      // still the full code list, while a MIXED run keeps its default members
      // compact instead of writing the whole run out. The result is
      // self-delimiting (`//`, `/QSP/`, `//QSP/`), which is what lets the join
      // below place it without doubling a separator.
      return '/' + run.map((code) => (code === defaultCode ? '/' : `${code}/`)).join('');
    };
    // The character the builder draws a word's `;;` codes on, read as the
    // render reads it, from the stored word: this save's copy has given a
    // custom character's code up for the code it draws, which can rank
    // otherwise as a head. The designation is this save's, which leaves out
    // one it has no way to write.
    const drawnHead = (group, stored) => resolveOverlayHeadIndex(stored.glyphs.map((glyph, index) =>
      ({ ...glyph, isHeadGlyph: group.glyphs[index].isHeadGlyph })));

    // What one word writes, from this save's copy of it and the stored word:
    // each character's segments (its own token last), the `;;` overlay it
    // writes, the character that overlay is drawn on and the one its stored
    // designation marks. A word that writes nothing (a bare empty one) is
    // null: it makes no seam and leaves a space run open.
    const writtenWord = (group, stored) => {
      const overlay = group.wordIndicators ?? null;
      // The word's `;;` codes are merged onto its head, so they are placed
      // with the head's parts. Only a custom code is spelled out, in a part or
      // among the `;;` codes, and only it or a part the string reads back as
      // plain ink is placed, so a word holding neither has nothing to place
      // and its head is not looked for.
      const overlayHead = overlay
        && (BlissSVGBuilder.#namesCustomWordCode(overlay.codes ?? [])
          || group.glyphs.some((glyph) => BlissSVGBuilder.#namesCustomCode(glyph.parts ?? [])
            || (glyph.parts ?? []).some(losesIndicator)))
        ? drawnHead(group, stored)
        : -1;
      placedWordCodes = null;
      const glyphArrays = group.glyphs.map((glyph, glyphIndex) =>
        serializeGlyph(glyph, glyphIndex === overlayHead ? overlay : null));
      const content = glyphArrays.flat().some(Boolean);
      if (!content && !serializeOptionsWithPosition(group)) return null;
      // A word-level indicator overlay is written as trailing `;;` (kept
      // by default; `flatten` collapses it onto the head as `;` instead), and
      // only where the word writes a character for it to sit on.
      const { codes = [], stripSemantic } = overlay ?? {};
      return {
        group,
        stored,
        glyphArrays,
        overlay: content ? overlay : null,
        overlayText: ';;' + (stripSemantic ? '!' : '') + (placedWordCodes ?? codes).join(';'),
        overlayHead,
        designation: group.glyphs.findIndex((glyph) => glyph.isHeadGlyph === true),
        // A character's own token is its last, after any kerning markers; one
        // written as nothing is no character to a reload.
        characters: stored.glyphs.filter((_, glyphIndex) => glyphArrays[glyphIndex].at(-1)),
      };
    };
    // Assembled after any head marker is stamped on, so a marked letter
    // of a text ends the text it is written in.
    const assemble = (glyphArrays) => withLettersJoined(glyphArrays).join('/');
    const markHead = (glyphArrays, head) => {
      const segments = glyphArrays[head];
      if (segments.at(-1)) segments[segments.length - 1] += '^';
    };
    const withOptions = (node, text, skipKeys) => {
      const prefix = serializeOptionsWithPosition(node, skipKeys);
      return prefix ? `${prefix}|${text}` : text;
    };
    // A word's caption has two spellings, the option and the block written
    // after everything else of the word. The block is the one written, with
    // nothing of the caption left in the bracket, wherever it reads back as
    // that caption after what the word writes before it; a caption no block
    // can hold stays in the bracket, as does a value that is no text (a key
    // written bare).
    const CAPTION_KEY = new Set(['caption']);
    const withCaption = (group, text) => {
      const options = group.options ?? {};
      if (Object.hasOwn(options, 'caption') && !judgeTextOptionValue('caption', options.caption)) {
        const caption = textOfValue(options.caption);
        const before = withOptions(group, text, CAPTION_KEY);
        if (closesWithCaption(before, caption)) return `${before}{${caption}}`;
      }
      return withOptions(group, text);
    };
    const loneWordText = ({ group, glyphArrays, overlay, overlayText, overlayHead, designation }) => {
      let text = assemble(glyphArrays);
      // Head-marker fidelity: a stored designation ALWAYS re-emits as
      // `^` on the marked glyph's last segment, matching toJSON's isHeadGlyph,
      // so a string round-trip never loses the designation — even when the
      // automatic head pick would re-derive the same glyph. Words without a
      // stored designation stay unmarked (the automatic pick is derived at
      // query time, never stored), unless the pick a reload makes from what is
      // written would carry the word's `;;` codes onto another character than
      // the builder drew them on: there the builder's head is marked. A word
      // holding no custom code is written as stored, so its head stays.
      let headIndex = designation;
      if (headIndex === -1 && overlay
        && group.glyphs.some((glyph) => BlissSVGBuilder.#namesCustomCode(glyph.parts ?? []))) {
        headIndex = BlissSVGBuilder.#movedHead(overlayHead, glyphArrays, text);
      }
      if (headIndex !== -1 && text) {
        markHead(glyphArrays, headIndex);
        text = assemble(glyphArrays);
      }
      return withCaption(group, overlay ? text + overlayText : text);
    };
    // Words with no space between them are one word to a reload, so they are
    // written as one, as mergeWithNext() leaves them: the first word's
    // options, `;;` overlay and head mark over every word's characters, and
    // the caption of the first word that has one. A later word's other
    // options are left out, so the overlay is drawn on the joined word's
    // head. A word that writes nothing is no word of it.
    const joinedWord = ([first, ...later]) => writtenWord(
      { ...first.group, options: optionsWithFirstCaption(first.group.options, later.map(({ group }) => group.options)), glyphs: [...first.group.glyphs, ...later.flatMap(({ group }) =>
        group.glyphs.map((glyph) => ({ ...glyph, isHeadGlyph: undefined })))] },
      { glyphs: [first, ...later].flatMap(({ stored }) => stored.glyphs) },
    );
    // The words written since the last space group.
    let joined = [];
    const writeJoined = () => {
      if (joined.length === 0) return;
      const word = joined.length === 1 ? joined[0] : joinedWord(joined);
      const text = loneWordText(word);
      if (spaceRun) segments.push(spellRun(spaceRun, defaultSpaceBefore(text, word.characters)));
      spaceRun = null;
      segments.push(text);
      joined = [];
    };

    for (const [groupIndex, group] of (obj.groups || []).entries()) {
      if (!group.glyphs) continue;
      // A malformed word (parser group.errorCode) never reaches serialization:
      // #normalizeFailedWordInvariant drops it from #rawBlissObj at rebuild
      // (retention family), so no errorSource replay survives here.
      if (isSpaceGroup(group)) {
        writeJoined();
        spaceRun ??= [];
        spaceRun.push(...group.glyphs.map(g => g.parts[0].codeName));
        continue;
      }
      const word = writtenWord(group, this.#rawBlissObj.groups[groupIndex]);
      if (word) joined.push(word);
    }
    writeJoined();
    // A run with no word after it reads back as ordinary spaces.
    if (spaceRun) segments.push(spellRun(spaceRun, 'TSP'));
    // Each space run is written self-delimiting, and the words between two
    // runs are one segment, so the segments join as they stand.
    let result = segments.join('');

    // A space run is emitted self-delimiting, so at the very start or end of
    // the string its outer separator can have nothing left to separate. Next to
    // ANOTHER slash that separator is half of the `//` that spells the space
    // itself and must stay; next to an explicit space code it is noise.
    if (result.startsWith('/') && !result.startsWith('//')) result = result.slice(1);
    if (result.endsWith('/') && !result.endsWith('//')) result = result.slice(0, -1);

    // Prefix global options with [opts]|| syntax
    const globalOptPrefix = serializeOptionsWithPosition(obj);
    if (globalOptPrefix) result = `${globalOptPrefix}||${result}`;

    return result;
  }

  /**
   * Returns the normalized parsed structure. Custom codes are decomposed to
   * built-in codes by default; { preserve: true } keeps custom names under
   * the same rule as toString() (typed definitions and bare aliases to one
   * existing code; multi-code shorthand always expands).
   *
   * @param {Object} [options]
   * @param {boolean} [options.preserve=false] - Keep custom glyph/shape code names
   * @param {boolean} [options.flattenIndicators=false] - Bake word-level (`;;`) indicators onto the head and omit the wordIndicators field
   * @param {boolean} [options.omitOptions=false] - Leave out every option the string form writes in brackets; part coordinates and kerning stay
   * @returns {Object} Plain object with groups/glyphs/options structure
   */
  toJSON(options = {}) {
    return this.#composition(options, false);
  }

  // The composition toJSON() returns, or with `forString` the deep copy
  // toString() writes from, in which a word is flattened where the default
  // saves leave no code in its `;;` list, as in the public JSON. Other deep
  // output, which merge() re-ingests, keeps the word as stored.
  #composition(options, forString) {
    const obj = structuredClone(this.#rawBlissObj);
    // A custom name reads the same way throughout one save, so it is parsed once.
    const readings = new Map();
    // How far down a character's name is read back. Deep output feeds the
    // string, which writes the name alone; the public JSON writes the parts
    // out beside it, so there the name restores the character's own options.
    const nameLevels = options.deep ? Infinity : 0;

    // The view without options is the in-place clear run on this working copy,
    // then the one rebuild rule that reads options: a head designation on a
    // glyph the clear left with nothing to write goes with it. Both run before
    // the flatten and before any `preserve` decision reads the tree. A flatten
    // ahead of them bakes the overlay onto a glyph the clear then empties, and
    // a name judged ahead of them is judged on options that are about to go.
    if (options.omitOptions) {
      BlissSVGBuilder.#clearOptionsFrom(obj, 0, undefined, readings);
      for (const group of obj.groups ?? []) {
        for (const glyph of group.glyphs ?? []) {
          if (designationIsUnwritten(glyph)) delete glyph.isHeadGlyph;
        }
      }
    }

    // Internal parse-warning record: consumed by #rebuild to repopulate
    // `warnings`, never part of the public composition data (absent from the
    // BlissJSON type). Strip it so toJSON() is clean authoring data and a JSON
    // round-trip does not re-emit a warning for an offender already dropped.
    delete obj._parseWarnings;

    // Publish the library's own vocabulary under the spelling JavaScript writes.
    // Default output is the authoring shape a caller reads, edits and hands
    // back, so it is JavaScript's view of the composition. `deep` output is
    // consumed by toString() and merge(), which are the DSL's view and the
    // internal one, and both keep the stored spelling: publishing there would
    // move the DSL serializer with it.
    const publishOptionSpellings = (node) => {
      if (options.deep || !node.options) return;
      node.options = Object.fromEntries(
        Object.entries(node.options).map(([key, value]) => [programmaticOptionKey(key), value])
      );
    };

    // Strip keys from all levels (keys are runtime identity, not composition data)
    delete obj.key;
    if (obj.options) delete obj.options.key;
    publishOptionSpellings(obj);
    // Transient options render and never serialize: that is the whole contract
    // of the channel, so the strip happens at every level it can appear on,
    // ungated by `deep` (merge() re-ingests deep output, which would otherwise
    // resurrect a nested bag).
    delete obj.transientOptions;

    // The laid-out character of a stored one, by its key: read once, and only
    // by a save that has a gap to measure.
    let glyphElements = null;
    const glyphElementOf = (key) => (glyphElements ??= new Map(
      this.composition.children.flatMap((word) => word.children).map((element) => [element.key, element])
    )).get(key);

    if (obj.groups) {
      // Strip keys from parts. Unless deep: true, also strip nested sub-parts
      // (internal expansion detail). The constructor re-expands from codeName
      // via BlissParser.expandParts(). `glyph` is the character holding `parts`
      // when they are its own, and absent for a part's inner parts.
      const stripParts = (parts, glyph) => {
        for (const [partIndex, part] of parts.entries()) {
          delete part.key;
          delete part.transientOptions;
          // Internal origin tag from the word-indicator merge (flatten path):
          // not composition data, never surfaced in serialized output.
          delete part._indicatorOrigin;
          // Single-code rename resolution records the user-written name
          // (also at character level): preserve
          // restores it, so `B291;MYIND` keeps MYIND and a standalone alias
          // keeps its name instead of leaking the resolved target. A BASE
          // slot with `;`-siblings restores only a name that survives
          // reparse: a `;`-part on a bare-alias base drops (strict
          // separation), so a bare-alias name stays decomposed there, while
          // a typed name dumb-appends and round-trips. Deep output keeps the
          // field for the toString()/merge() pipelines; public output drops it.
          // Where the name places the code it renames, the position written
          // where it was used is what the name is written with.
          const used = options.preserve && part._aliasCodeName
            ? BlissSVGBuilder.#positionAtUse(part) : null;
          if (used) {
            const namedDef = blissElementDefinitions[part._aliasCodeName];
            // A decorated part (coordinates or options) restores only a PURE
            // rename chain: a decorated custom anatomy dissolved its own
            // state into this part, and the written name would re-emit it as
            // instance decoration (the glyph-
            // level consult keeps such a name at the clean-glyph level).
            const decorated = (used.x ?? 0) !== 0 || (used.y ?? 0) !== 0 || part.options;
            // The name also has to leave nothing to bring back. A sole part
            // carrying the character's own recording, with no options of its
            // own to write, is written as the whole character, so the
            // character is what the name is judged against. The string does
            // not write what the name gives the one part of a character
            // written alone (every definition's own options sit there); the
            // public JSON writes every part in a slot, options and all.
            // Anywhere else the name is
            // written in a part slot (`[opts]>NAME` included) and puts its
            // options on the part.
            const soleRecord = parts.length === 1 && glyph?._aliasCodeName === part._aliasCodeName;
            const ownOptions = soleRecord && options.deep
              ? BlissSVGBuilder.#withoutLook(part.options, BlissSVGBuilder.#loneLookOf(part._aliasCodeName, readings))
              : part.options;
            const writesOwnOptions = Object.entries(ownOptions ?? {})
              .some(([key, value]) => key !== 'key' && writesOptionValue(key, value));
            const writtenAsCharacter = soleRecord && !writesOwnOptions;
            const keepsOptions = writtenAsCharacter
              ? BlissSVGBuilder.#keepsNamedOptions(glyph, part._aliasCodeName, 'glyph', readings)
              : BlissSVGBuilder.#keepsNamedOptions(part, part._aliasCodeName, 'part', readings);
            if ((partIndex > 0 || parts.length === 1
                || (namedDef && !BlissSVGBuilder.#isBareAliasDefinition(namedDef)))
                && (!decorated || BlissSVGBuilder.#renameChainIsPure(part._aliasCodeName))
                && keepsOptions) {
              part.codeName = part._aliasCodeName;
              for (const axis of ['x', 'y']) {
                if (used[axis] === undefined) delete part[axis];
                else part[axis] = used[axis];
              }
              delete part._aliasPosition;
            } else if (!keepsOptions && part.codeName === part._aliasCodeName) {
              // A part that already carries the name (a typed shape written
              // alone, which nothing renamed) would read to the string as one
              // whose name was kept here, so the recording goes with the
              // verdict and the string asks for itself.
              delete part._aliasCodeName;
            }
          }
          if (!options.deep) {
            delete part._aliasCodeName;
            delete part._aliasPosition;
          }
          if (part.options) delete part.options.key;
          publishOptionSpellings(part);
          // An inline text is written as its text: its code name is the
          // library's own and no output shows it. The copy toString() writes
          // from keeps it, to tell the part from one that failed.
          if (part.codeName === TEXT_PART_CODE && !forString) delete part.codeName;
          // Default output drops definition-derived anchor metadata the renderer
          // recomputes from the code; isIndicator/width stay (a documented part of
          // the default shape). deep output keeps everything for toString()/merge().
          if (!options.deep) {
            delete part.anchorOffsetX;
            delete part.anchorOffsetY;
          }
          if (options.deep && part.parts) {
            stripParts(part.parts);
          } else {
            // Written without the parts it holds, a part carries their
            // failure: an alias of a word, kept by its name in a preserve
            // save, holds the word, which fails, and the default save writes
            // that failure where it spells the alias out.
            const failure = part.errorCode ? undefined : heldFailure(part.parts);
            if (failure) Object.assign(part, { error: failure.error, errorCode: failure.errorCode });
            delete part.parts;
          }
        }
      };

      for (const group of obj.groups) {
        delete group.key;
        delete group.transientOptions;
        if (group.options) delete group.options.key;
        publishOptionSpellings(group);

        // flattenIndicators bakes the word-level overlay onto the head as
        // character-level parts and drops the field, reproducing the pre-overlay
        // (primitive) serialization. Default keeps the overlay (resolved at
        // render, re-emitted as `;;`), except where the default saves would
        // leave none of its codes in the list (#spellsOutOntoHeadAlone).
        // (An all-empty word keeps its unflattenable overlay: headIndex -1.)
        const flattens = options.flattenIndicators
          || (!options.preserve && (!options.deep || forString) && !!group.wordIndicators
            && BlissSVGBuilder.#spellsOutOntoHeadAlone(group.wordIndicators.codes ?? [], readings));
        const overlayHeadIndex = flattens && group.wordIndicators && group.glyphs?.length
          ? resolveOverlayHeadIndex(group.glyphs)
          : -1;
        if (overlayHeadIndex !== -1) {
          const head = group.glyphs[overlayHeadIndex];
          head.parts = mergeWordIndicatorsOntoHead(
            head, group.wordIndicators, blissElementDefinitions, (code) => BlissParser.parse(code)
          );
          // A head with baked indicator parts is no longer a bare single code,
          // so clear its single-code identity to force part-based serialization
          // (`B291;B81`); otherwise serializeGlyph emits the bare codeName and
          // drops the baked parts. The one exception is a custom glyph under
          // `preserve` that still carries what its name supplies: it keeps its
          // name and re-emits the overlay as a delta (`_LOVE;B81`), so leave
          // its identity intact.
          if (head.glyphCode && head.parts.some(p => p.isIndicator)
              && !(options.preserve && !builtInCodes.has(head.glyphCode)
                && BlissSVGBuilder.#keepsNamedOptions(head, head.glyphCode, 'glyph', readings, nameLevels))) {
            delete head.glyphCode;
            delete head.isBlissGlyph;
          }
          delete group.wordIndicators;
        }

        // The word's `;;` codes are merged onto its head, so they are placed
        // with the head's parts. Only a custom code is spelled out, in a part
        // or among the `;;` codes, so a word naming none has nothing to place
        // and its head is not looked for. Deep output places nothing: it feeds
        // the string, which places what it writes itself.
        // A save that spells every name out writes the gap a kerning table
        // of a character's own made. Deep output that is not the string's is
        // read back with each table as stored, so nothing is written there.
        const spelledRules = !options.preserve && (!options.deep || forString)
          ? this.#writeOwnKerning(group.glyphs ?? [], readings, glyphElementOf) : null;

        const glyphsNameCustomCode = group.glyphs?.some((glyph) => BlissSVGBuilder.#namesCustomCode(glyph.parts ?? []));
        const overlayHead = !options.deep && group.wordIndicators && group.glyphs
          && (glyphsNameCustomCode || BlissSVGBuilder.#namesCustomWordCode(group.wordIndicators.codes ?? []))
          ? resolveOverlayHeadIndex(group.glyphs)
          : -1;

        if (group.glyphs) {
          for (const [glyphIndex, glyph] of group.glyphs.entries()) {
            delete glyph.key;
            delete glyph.transientOptions;
            if (glyph.options) delete glyph.options.key;
            publishOptionSpellings(glyph);
            if (glyph.parts) {
              // The public JSON spells a custom code out as the string does,
              // so another instance can read it without the definition: a
              // part named by one is published as the parts it draws, each
              // where it was drawn, and each drawn for a custom indicator
              // marked as one, which the string cannot write. `preserve`
              // keeps the names, and `deep` output feeds the string, which
              // spells them out itself.
              if (!options.preserve && !options.deep) {
                const overlay = glyphIndex === overlayHead ? group.wordIndicators : null;
                const written = BlissSVGBuilder.#writtenParts(glyph.parts, () => false, readings, overlay, true, () => false, true);
                glyph.parts = written.parts;
                if (written.codes) group.wordIndicators = { ...overlay, codes: written.codes };
              }
              stripParts(glyph.parts, glyph);
            }

            // Did this glyph ever have an identity code? Read it BEFORE the
            // rename below, which drops the code for a custom glyph decomposed
            // to portable parts. That glyph is anonymous on purpose, so its
            // identity goes; its layout data stays unless a published code
            // brings it back. A glyph that never had a code has nothing to
            // re-derive anything from. See the metadata gate further down.
            const hadIdentityCode = !!glyph.glyphCode;

            // Normalize glyphCode → codeName for public API
            if (glyph.glyphCode) {
              // Decompose custom glyphs to portable codes by default, and under
              // `preserve` a custom glyph that no longer carries what its name
              // supplies, which reading the name back would restore.
              if (!builtInCodes.has(glyph.glyphCode) && (!options.preserve
                  || !BlissSVGBuilder.#keepsNamedOptions(glyph, glyph.glyphCode, 'glyph', readings, nameLevels))) {
                const def = blissElementDefinitions[glyph.glyphCode];
                if (def?.codeString) {
                  // Resolve to the underlying built-in code (null for complex compositions)
                  const resolved = BlissSVGBuilder.#resolveToBuiltInCode(glyph.glyphCode);
                  if (resolved) glyph.codeName = resolved;
                  // This resolution is the one place a typed glyph's identity
                  // drops from deep output, which feeds re-ingest pipelines
                  // (merge): record the written name so preserve can restore
                  // a clean instance downstream. An existing recording (a
                  // bare alias written OVER this glyph) outranks its own name.
                  // The deep gate pairs with the `!options.deep` strip below;
                  // either alone keeps public output clean, so keep both.
                  if (options.deep) glyph._aliasCodeName ??= glyph.glyphCode;
                } else {
                  glyph.codeName = glyph.glyphCode;
                }
              } else {
                glyph.codeName = glyph.glyphCode;
              }
              delete glyph.glyphCode;
            }
            // Parts already use codeName internally, no rename needed

            // Glyph-level rename recording:
            // public preserve output restores the written name only for a
            // clean instance of the definition's anatomy. Deep output stays
            // raw (codeName = the typed target), the definition the string's
            // preserve writer reads the glyph against; toString restores via
            // its own consult instead.
            // The recording never reaches public output in either mode.
            if (options.preserve && !options.deep) {
              const name = glyph._aliasCodeName
                ?? (glyph.codeName && !builtInCodes.has(glyph.codeName) ? glyph.codeName : null);
              if (name) {
                const written = BlissSVGBuilder.#preservedWrittenName(name, glyph, readings);
                if (written) glyph.codeName = written;
              }
            }
            if (!options.deep) delete glyph._aliasCodeName;

            // Default output omits glyph-classification metadata, layout data
            // included (the letter, the kerning table, a punctuation mark's
            // word space): it is fully derived from the code and re-derived on
            // reconstruction (see #reapplyGlyphMetadata), so it is not
            // user-authored composition data. deep output keeps it for
            // toString()/merge(). (issue #28 toJSON audit)
            //
            // "Derived from the code" only holds where there IS a code. A
            // glyph wearing a part-scope option (`[opts]>B1`, where the option
            // binds the code to the PART) has none: dropping its metadata made
            // a rebuild forget the layout data its code brings. Keep the
            // metadata exactly where nothing can re-derive it.
            //
            // A custom glyph spelled out to anonymous parts is the other: a
            // rebuild re-derives layout data from a glyph's code alone, never
            // from its parts, so a typed glyph drawn from a decorated digit
            // (`B9:1`) or punctuation mark keeps its kerning or word space
            // only if its layout data is written out. Its identity is not.
            if (!options.deep && hadIdentityCode) {
              delete glyph.isBlissGlyph;
              delete glyph.isIndicator;
              if (glyph.codeName !== undefined) {
                delete glyph.char;
                delete glyph.isExternalGlyph;
                delete glyph.kerningRules;
                delete glyph.shrinksPrecedingWordSpace;
              }
            }
            // An inline text character has no code either, yet nothing has to
            // be kept for it: a rebuild reads that it is external, the letter
            // it is and the table it kerns by from its text part.
            if (!options.deep && BlissSVGBuilder.#isTextCharacter(glyph)) {
              delete glyph.isExternalGlyph;
              delete glyph.char;
              delete glyph.kerningRules;
            }
            // A table still written here is one no code brings back. Where
            // the character kerned by a table of its own, the save writes
            // the one its spelling brings, as the string's reload reads it:
            // the gap the own table made is in the marker (#writeOwnKerning).
            // A character an object gave neither a code nor a table kerned
            // by none, which is a table of its own as well: without the
            // spelled one beside the marker, a reload adds the marker to a
            // gap that never closed, once more on every trip.
            const spelled = spelledRules?.get(glyph);
            const hasNoCode = glyph.codeName === undefined && !BlissSVGBuilder.#isTextCharacter(glyph);
            if (spelled !== undefined && !options.deep && (glyph.kerningRules !== undefined || hasNoCode)) {
              if (Object.keys(spelled).length > 0) glyph.kerningRules = { ...spelled };
              else delete glyph.kerningRules;
            }
          }

          // A reload picks the head of a word with no designation by the codes
          // published, its characters' codes named as its identity, and a
          // custom code is published as the code it draws, which can rank
          // otherwise (#movedHead). Where that pick is another character than
          // the one the builder drew the `;;` codes on, the builder's head is
          // marked. Deep output has no head here: the string marks what it
          // writes itself.
          if (glyphsNameCustomCode && overlayHead !== -1) {
            const reloadHead = resolveOverlayHeadIndex(group.glyphs.map((glyph) =>
              ({ glyphCode: glyph.codeName, parts: glyph.parts, isHeadGlyph: glyph.isHeadGlyph })));
            if (reloadHead !== overlayHead) group.glyphs[overlayHead].isHeadGlyph = true;
          }
        }
      }
    }
    return obj;
  }

  // The kerning table a character reads back with where every custom name in
  // its `parts` is spelled out: the one the built-in code or the letter that
  // leads it brings. `fused` where the spelling holds a second base part,
  // which makes a character no table places. Null for a plain letter, which
  // is given its table from the letter wherever it is read.
  static #spelledKerningRulesOf(parts, readings) {
    const spelled = BlissSVGBuilder.#spelledOutParts(parts, () => false, readings);
    const [lead] = spelled;
    if (lead?.codeName === TEXT_PART_CODE && lead._aliasCodeName === undefined) return null;
    const rules = lead?.codeName === TEXT_PART_CODE
      ? letterKerningRulesOf(lead.text)
      : layoutDefinitionOf(lead?.codeName, blissElementDefinitions)?.kerningRules;
    return { rules: rules ?? {}, fused: basePartCount(spelled) > 1 };
  }

  // A default save spells every custom name out in built-in codes, and a
  // character read back from those kerns by the table they bring. Where a
  // character of `glyphs` (one word's, as stored) kerned by another table,
  // one its definition sets or one an object wrote on it, the gap that table
  // made to the next character is written on that character as a relative
  // kerning marker, added to one already there. An absolute marker sets the
  // gap whatever a table says and stands as it is. The gap is the layout's
  // own answer (kerningOver), asked of the character `glyphElementOf` finds
  // by its key. An emptied character stands between no two.
  //
  // Returns, by character, the table its spelling brings where that is not
  // the one stored on it: what the object save writes on a character it
  // writes without a code.
  #writeOwnKerning(glyphs, readings, glyphElementOf) {
    const spelledRules = new Map();
    let previousRules = null;
    for (const glyph of glyphs) {
      if (glyph.parts?.length === 0) continue;
      const written = glyph.options?.relativeKerning;
      const marker = typeof written === 'number' ? written : 0;
      const markerSetsGap = typeof written !== 'number' && typeof glyph.options?.absoluteKerning === 'number';
      const over = previousRules === null || markerSetsGap ? null : glyphElementOf(glyph.key)?.kerningOver(previousRules);
      if (over) {
        glyph.options = { ...glyph.options, relativeKerning: addendReaching(over.to, over.from, marker + over.apart) };
        if (glyph.options.relativeKerning === 0) delete glyph.options.relativeKerning;
        if (Object.keys(glyph.options).length === 0) delete glyph.options;
      }

      const spelled = glyph.parts ? BlissSVGBuilder.#spelledKerningRulesOf(glyph.parts, readings) : null;
      const stored = glyph.kerningRules ?? {};
      if (spelled !== null && !holdSameRules(stored, spelled.rules)) spelledRules.set(glyph, spelled.rules);
      const kernedBy = basePartCount(glyph.parts ?? []) > 1 ? {} : stored;
      const readsBackBy = spelled === null ? kernedBy : spelled.fused ? {} : spelled.rules;
      previousRules = holdSameRules(kernedBy, readsBackBy) ? null : readsBackBy;
    }
    return spelledRules;
  }

  /**
   * Returns the SVG content (path elements and groups) as a string.
   * This is useful when you need only the primary graphical content of the SVG for manipulation or for use in complex SVG compositions.
   *
   * @returns {string} SVG content string
   */
  get svgContent() {
    const render = this.#contentRender();
    // Its filter ids carry the whole picture's hash, as svgCode's do, so the
    // whole picture is written only where the content holds one.
    return render.filterCount === 0 ? render.content : fillFilterIds(render.content, this.#pictureMarkup(render));
  }

  /**
   * Returns the SVG as a DOM Element.
   * This property is useful when you need to directly manipulate the SVG using the native DOM API.
   * 
   * @returns {SVGSVGElement} SVG DOM element
   */
  get svgElement() {
    const parser = new DOMParser();
    const doc = parser.parseFromString(this.#svgCode, 'image/svg+xml');
    return doc.documentElement;
  }
  
  /**
   * Returns the SVG code as a string, without the XML declaration.
   * This is suitable for embedding the SVG within HTML documents or using it with virtual DOM libraries like React and Preact.
   * 
   * @returns {string} SVG string without XML declaration
   */
  get svgCode() {
    return this.#svgCode;
  }

  /**
   * Returns the SVG code as a string, including the XML declaration.
   * This is suitable for creating standalone SVG files.
   * 
   * @returns {string} SVG string with XML declaration
   */
  get standaloneSvg() {
    return `<?xml version="1.0" encoding="utf-8"?>\n${this.#svgCode}`;
  }


  // A definition's code string as it is judged and stored: every X run written
  // as the inline text that means the same, by the reader a written string
  // goes through, so a definition is the same whichever spelling wrote it and
  // no reader of a stored code string meets an X run. Then read as an input
  // string is, without the whitespace outside its brackets and text blocks.
  static #readCodeString(written) {
    return withoutInputWhitespace(textSpellingOf(written));
  }

  // Parser-transient tokens that are DSL syntax, not registry codes: defining
  // one would change what the bare token means at the use site (a definition
  // named RK shadows the kerning marker).
  static #RESERVED_SYNTAX_NAMES = new Set(['RK', 'AK', 'SP']);

  // Validates a definition code string
  static #validateCode(code) {
    if (typeof code !== 'string' || code.trim().length === 0) {
      throw new Error('Definition code must be a non-empty, non-whitespace string.');
    }
    // Control (Cc) and format (Cf) characters — and any whitespace other
    // than a plain space (no-break space, line/paragraph separators) — make
    // a key that LOOKS like a normal code but can never be typed at a use
    // site: the definition registers unreachable, silently. Reject with the
    // code point named. A plain interior space stays allowed (the full code
    // grammar is a separate decision).
    const invisible = code.match(/[\p{Cc}\p{Cf}]|[^\S ]/u);
    if (invisible) {
      const hex = invisible[0].codePointAt(0).toString(16).toUpperCase().padStart(4, '0');
      throw new Error(`Definition code contains an invisible character (U+${hex}). Use visible characters only.`);
    }
    // A name an X run is written by (X and letters, a hyphen allowed between
    // two of them) is read as the text of those letters wherever it is
    // written, never as a name, so a definition under it could not be reached.
    // A name that leaves that grammar (XRAY1, XRAY-1) reaches its definition.
    if (textOfXCode(code) !== null) {
      throw new Error(`"${code}" collides with the external-character namespace (X followed by letters): the parser reads such tokens as external text, so this definition would be unreachable. Choose a name that is not X followed by letters.`);
    }
    if (BlissSVGBuilder.#RESERVED_SYNTAX_NAMES.has(code)) {
      throw new Error(`"${code}" is reserved DSL syntax (the kerning and space markers RK, AK, SP) and cannot be defined.`);
    }
  }

  // Existence/overwrite gate shared by all four define paths. A built-in
  // definition is part of the universal primitive set every portable
  // composition relies on: replacing one would change what existing strings
  // render in this instance only, so overwrite:true refuses it (mirroring
  // removeDefinition/patchDefinition). Without overwrite, an existing code
  // (built-in or custom) keeps landing in skipped[] via the already-exists
  // throw.
  static #assertReplaceable(code, options) {
    if (!blissElementDefinitions[code]) return;
    if (options.overwrite && protectedCodes.has(code)) {
      throw new Error(`define("${code}"): cannot overwrite built-in definitions.`);
    }
    if (!options.overwrite) {
      // Typed so define()'s catch classifies by code, not by message text: a
      // definition NAMED "already exists" must land in errors, not skipped.
      const error = new Error(`define("${code}"): code already exists. Use { overwrite: true } to replace.`);
      error.code = 'ALREADY_EXISTS';
      throw error;
    }
  }

  // ── Define validation helpers ───────────────────────────────────

  // Extract referenced codes from a codeString (strips positions, options, etc.)
  // Content names no code: what an option bracket holds, a caption block and
  // an inline text are content in every definition. The code string is read
  // with its content taken out, so it is split where a use of it is split,
  // and each code is read behind the brackets that lead its slot. An empty
  // option region in front of it is read as nothing, as a use reads it.
  static #extractReferencedCodes(codeString) {
    if (!codeString) return [];
    return judgedCodeString(withoutEmptyRegion(codeString))
      .split(/[;/]+/)
      .map(part => behindLeadingBrackets(part).split(':')[0].replace(/\^$/, ''))
      .filter(code => code.length > 0 && code !== TEXT_STAND_IN);
  }

  // Why a typed definition's code string is a word where one character is
  // asked for: the inline text of several letters it writes, which is one
  // character for each, or the `/` it writes.
  static #wordReasonOf(codeString) {
    const text = BlissSVGBuilder.#wordTextOf(codeString);
    return text ? `"${text}" is one character for each of its letters` : 'its codeString contains "/"';
  }

  // The first inline text a code string writes that is a word, as written:
  // a text of several letters, which is one character for each whatever
  // draws them.
  static #wordTextOf(codeString) {
    return textsOf(codeString).find(({ content }) => characterCountOfText(content) > 1)?.written;
  }

  // Resolve a custom glyph code to its underlying built-in code (for toJSON).
  // Follows the chain until a built-in code is found.
  static #resolveToBuiltInCode(code, visited = new Set()) {
    if (visited.has(code)) return code;
    visited.add(code);
    const def = blissElementDefinitions[code];
    if (!def?.codeString) return code;
    // Only a code string that is one code reference resolves further. A
    // separator, a coordinate, a part bracket or its part-scope marker makes
    // it a composition no single code draws, and its text would otherwise be
    // published as a code name (`[color=red]>B291`). A character bracket
    // leading it is the definition's own options, not part of what it draws,
    // so it is read off first; any other bracket comes with a `>`, `;` or `/`,
    // and the `[` stays only so that no bracket text can ever be published.
    // An inline text is content and names no code.
    const renamed = BlissSVGBuilder.#renamedCode(def.codeString);
    if (!/[;/:[>]/.test(renamed) && !renamed.includes(TEXT_STAND_IN)) {
      if (builtInCodes.has(renamed)) return renamed;
      return BlissSVGBuilder.#resolveToBuiltInCode(renamed, visited);
    }
    return null; // Complex codeString — parts already expanded, no single code
  }

  // The options a defined code gives the part it names, or undefined: what the
  // parser gives that part in a `;` slot, so every way a definition brings
  // options counts alike (its defaultOptions, the character bracket leading
  // its code string, what an alias's target brings). Built-in or custom, a
  // definition's options are part of what its code is, like its strokes: a
  // clear on a part named by one returns it to them instead of stripping them,
  // and a save that writes the name does not repeat them. A code the registry
  // does not hold names nothing.
  static #ownLookOf(code, readings = new Map()) {
    if (!code || !Object.hasOwn(blissElementDefinitions, code)) return undefined;
    return BlissSVGBuilder.#readingOf(code, 'part', readings)?.options;
  }

  // The options the parser gives the part of a character written as `code`
  // alone, or undefined: #ownLookOf's question asked where the name stands
  // alone rather than in a `;` slot. A slot reads a name as it reads standing
  // alone, through every link it renames, so the answers differ only for a
  // name standing for several codes: alone they are the character's parts,
  // in a slot one part holds them. Every definition's own options sit on that
  // part, never on the character. Only a name that reads as one part records
  // itself on that part, so the first is the one.
  static #loneLookOf(code, readings = new Map()) {
    if (!code || !Object.hasOwn(blissElementDefinitions, code)) return undefined;
    return BlissSVGBuilder.#readingOf(code, 'glyph', readings)?.parts?.[0]?.options;
  }

  // The own look of the element `node` at `level` (3 a part), read from the
  // code the part was written as; undefined at every other level. A character
  // named by a code holds that code as its one part, and the look belongs to
  // that part, so a clear at character level leaves it off the character,
  // where it would style every part added beside the code. Shared by the clear
  // and by the removal of a named option, so both return an element to the
  // same look.
  //
  // A part a single-code rename resolved (a shape whose code string is `C8`
  // is stored as `C8`) records the name it was written as, and the parser gave
  // it that name's options. The same recording on the one part of a character
  // written alone came down from the character, so that part holds what the
  // name gives the one part of a character written alone. `character` is the
  // character the part belongs to.
  static #ownLookAt(node, level, character, readings) {
    if (level !== 3) return undefined;
    const name = node._aliasCodeName;
    if (name !== undefined && name === character?._aliasCodeName) return BlissSVGBuilder.#loneLookOf(name, readings);
    return BlissSVGBuilder.#ownLookOf(name ?? node.codeName, readings);
  }

  // A part's `bag` without the values `look`, what its code brings by its
  // definition, holds the same of: they are part of what the code is, so the
  // canonical string does not repeat them (`REFSQUARE`, not
  // `[stroke-dasharray=0 0.999]>REFSQUARE`, and likewise a custom name
  // `preserve` keeps). A different value is an override and is written. Both
  // bags hold the stored spelling of every key, so the keys compare as they
  // stand.
  static #withoutLook(bag, look) {
    if (!bag || !look) return bag;
    return Object.fromEntries(Object.entries(bag).filter(([key, value]) =>
      !Object.hasOwn(look, key) || serializeOptionValue(look[key]) !== serializeOptionValue(value)));
  }

  // One element's options emptied of everything the canonical string writes in
  // brackets, in place. `level` is 0 for the composition, 1 a word, 2 a
  // character and 3 a part. Shared by the view without options, which runs it
  // on toJSON's working copy, and by the in-place clears, so the two cannot
  // disagree about what an option is.
  //
  // What stays is what the string writes outside a bracket, or never writes:
  // a part's coordinates, a character's kerning (the JSON keeps it in the bag,
  // the string writes it as an `RK:`/`AK:` marker), the runtime `key`, and the
  // options a part's own code brings by its definition. A character, word or
  // composition position has no spelling outside a bracket, so it goes with
  // the rest. Transient options sit in a bag of their own and are never
  // touched. `character` is the character a part belongs to.
  //
  // A bag with nothing to take off is left exactly as it was, so a composition
  // with no options saves the same with the view as without it.
  static #clearOwnOptions(node, level, character, readings) {
    if (level === 3) BlissSVGBuilder.#expandLateShape(node);
    const bag = node.options ?? {};
    const kept = {};
    for (const [key, value] of Object.entries(bag)) {
      if (key === 'key' || (level === 2 && Object.hasOwn(KERNING_OPTION_KEYS, key))) kept[key] = value;
    }
    Object.assign(kept, BlissSVGBuilder.#ownLookAt(node, level, character, readings));
    const keptKeys = Object.keys(kept);
    const changed = keptKeys.length !== Object.keys(bag).length || keptKeys.some((key) => bag[key] !== kept[key]);
    if (changed) {
      // The composition keeps an empty bag, the shape its JSON always has.
      if (keptKeys.length > 0 || level === 0) node.options = kept;
      else delete node.options;
    }
    if (level < 3) {
      delete node.x;
      delete node.y;
    }
    const overlay = level === 1 ? node.wordIndicators : undefined;
    if (overlay?.codes?.length) {
      const codes = overlay.codes.map((code) => BlissSVGBuilder.#wordIndicatorCodeWithoutOptions(code));
      if (codes.some((code, i) => code !== overlay.codes[i])) node.wordIndicators = { ...overlay, codes };
    }
  }

  // A part named by a shape defined after the composition was built still holds
  // the bare name, so the options that definition brings sit in no bag: only in
  // what the parser reads the name as in a part's slot. This puts that reading
  // in place of the bare name, with the part's own options over it: the node
  // the part would hold had the definition existed when it was built. The slot
  // is read with no coordinate written, so the reading has no position of its
  // own and the part keeps the one it has. Every save writes the part that way,
  // and a clear makes the same expansion first, since it can take off only what
  // is in the tree. Returns whether the node was expanded.
  static #expandLateShape(node, readings = new Map()) {
    if (node.parts || node.errorCode || builtInCodes.has(node.codeName)) return false;
    const def = blissElementDefinitions[node.codeName];
    if (!def?.isShape || !def.codeString) return false;
    const reading = BlissSVGBuilder.#readingOf(node.codeName, 'part', readings);
    if (!reading) return false;
    const { options } = node;
    Object.assign(node, structuredClone(reading));
    if (options) node.options = { ...node.options, ...options };
    return true;
  }

  // The same clear on `node` and on everything below it: a composition's words,
  // a word's characters, and the parts of a character or of a part at any
  // depth, down to a part named by a definition with a code string. What sits
  // inside that part is the definition's (part brackets in its code string
  // included), so the clear returns the part to the definition's options and
  // leaves its insides as they are. A part holding parts under no such name
  // (object input) is cleared through. `character` is the character the parts
  // below belong to.
  static #clearOptionsFrom(node, level, character, readings = new Map()) {
    BlissSVGBuilder.#clearOwnOptions(node, level, character, readings);
    const named = level === 3 && Object.hasOwn(blissElementDefinitions, node.codeName ?? '');
    if (named && typeof blissElementDefinitions[node.codeName].codeString === 'string') return;
    const children = level === 0 ? node.groups : level === 1 ? node.glyphs : node.parts;
    for (const child of children ?? []) {
      BlissSVGBuilder.#clearOptionsFrom(child, Math.min(level + 1, 3), level === 2 ? node : character, readings);
    }
  }

  // The parts a save writes for `parts`: a part named by a custom definition
  // with a code string gives way to the parts it holds, recursively, so no
  // instance needs the definition to read the save. One step for both saves,
  // so the string and the public JSON spell a custom code out alike; the
  // string then formats the parts, the JSON publishes them. `keepsName(part,
  // index, parts)` says where the save writes the name instead.
  //
  // A built-in is never spelled out, nor a part that failed: it re-reads by
  // the name it was written with, and spelling out a composite alias
  // (`_X` -> `B291;B81`) would change what the warned text reloads to. A code
  // drawn by its own function has nothing to spell out into. A shape defined
  // after the composition was built still holds the bare name, so it is first
  // given the node it would hold had the definition existed then, and spelled
  // out from there. A part with no code is left as it stands: the string drops
  // it, the JSON publishes it.
  //
  // A spelled-out part's options go under each inner part's own, and its
  // position is added to theirs. Presence, not value: an axis nobody wrote is
  // unset, not zero. An unset axis leaves the part wherever it sits on its
  // own, which is the origin for an ordinary shape but a computed placement
  // for an indicator, so filling in a `0` the author never wrote reloads as a
  // different picture. The two questions are asked separately from here.
  //
  // A non-zero offset forces a value either way: an unset axis would have to
  // be written as that part's own default plus the offset, and only the
  // layout knows the default. Approximated as 0, which is exact for every
  // ordinary part and off by the anchor placement for an indicator.
  //
  // An axis written on the spelled-out part, a zero included, is written on
  // each ordinary part it spells out into. Such a part sits at the composite's
  // origin unless it wrote its own place, so the written axis says exactly
  // where it is, and the part stays a position the leading-indicator rule
  // reads: dropping the zero made the reload drop an indicator the builder had
  // kept. An indicator's place is the indicator layout's, so under a zero
  // offset it is left to the reload.
  //
  // The addition is arithmetic only because the positioning invariant
  // guarantees it: an axis on the authoring structure is a finite number or
  // absent, whichever channel wrote it. Without that guarantee `+`
  // concatenates, and a string `'3'` under a zero offset becomes `30`. Any new
  // route that writes an axis belongs behind normalizePositionFields, not
  // behind a second coercion here.
  //
  // Given `sources`, it records where each part it returns came from: the
  // indexes leading from `parts` down to the stored node the part is written
  // from, `[i]` for a part written as it is stored and `[i, j, ...]` for one
  // inside a spelled-out part. A shape defined after the composition was built
  // adds a `null` step, since its parts were never stored and nothing below it
  // can be found. #placedAsDrawn reads the paths to find where the builder drew
  // each written part.
  static #spelledOutParts(parts, keepsName, readings, sources = null, path = [], offsetX = 0, offsetY = 0, writtenX = false, writtenY = false) {
    const placesThrough = offsetX !== 0 || offsetY !== 0 || writtenX || writtenY;
    return parts.flatMap((part, partIndex) => {
      const source = sources && [...path, partIndex];
      if (!part.codeName) {
        sources?.push(source);
        return [part];
      }
      const takesWrittenAxis = part.isIndicator !== true;
      const hasX = part.x !== undefined || offsetX !== 0 || (writtenX && takesWrittenAxis);
      const hasY = part.y !== undefined || offsetY !== 0 || (writtenY && takesWrittenAxis);
      const x = (part.x ?? 0) + offsetX;
      const y = (part.y ?? 0) + offsetY;
      if (!builtInCodes.has(part.codeName) && !part.errorCode && !keepsName(part, partIndex, parts)) {
        if (part.parts) {
          return BlissSVGBuilder.#spelledOutParts(BlissSVGBuilder.#underOuterOptions(part.parts, part.options),
            keepsName, readings, sources, source, x, y, hasX, hasY);
        }
        const node = structuredClone(part);
        if (BlissSVGBuilder.#expandLateShape(node, readings)) {
          return BlissSVGBuilder.#spelledOutParts([node], keepsName, readings, sources, source && [...source, null],
            offsetX, offsetY, writtenX, writtenY);
        }
      }
      sources?.push(source);
      if (!placesThrough) return [part];
      const placed = { ...part };
      if (hasX) placed.x = x;
      if (hasY) placed.y = y;
      return [placed];
    });
  }

  // `parts`, each with `outer` under its own options: a part's own value wins,
  // the order nested <g> attribute inheritance resolves to. Keys meet by the
  // attribute they write, not by name: `color` writes `stroke` (and camel
  // `strokeWidth` its kebab form), and the renderer lets the explicit key beat
  // its alias, so an outer `stroke` beside a part's own `color` would flip the
  // part's paint on reload unless it yields here. A part `outer` adds nothing
  // to is left as it stands.
  static #underOuterOptions(parts, outer) {
    if (!outer) return parts;
    const channel = (key) => (key === 'color' ? 'stroke' : key === 'strokeWidth' ? 'stroke-width' : key);
    return parts.map((part) => {
      const own = new Set(Object.keys(part.options ?? {}).map(channel));
      const inherited = Object.entries(outer).filter(([key]) => !own.has(channel(key)));
      return inherited.length > 0 ? { ...part, options: { ...Object.fromEntries(inherited), ...part.options } } : part;
    });
  }

  // The parts a save writes for a character: spelled out, then each placed
  // where the builder drew it. With `overlay`, the word's `;;` overlay on this
  // character, the overlay's codes are placed along with them, and where
  // `spellsOutCodes` (every save but `preserve`), a code named by a custom
  // definition is written as the built-in codes it draws, as a part named by
  // one is (#spelledOutWordCodes). `losesIndicator(part)` names a part the
  // save's reload reads as plain ink though the builder drew it as an
  // indicator; a character holding one is placed even where nothing in it is
  // spelled out. Where `keepsIndicators` (the JSON, which can write the flag),
  // each part spelled out of a custom indicator is marked as one
  // (#flaggedAsIndicators) before it is placed, so the placement lays it out
  // as the save's reload will. Returns `{ parts, codes }`, `codes` the
  // overlay's codes as the save writes them where they are not the stored
  // ones, else null.
  static #writtenParts(parts, keepsName, readings, overlay = null, spellsOutCodes = false, losesIndicator = () => false, keepsIndicators = false) {
    const spellsOutWordCodes = spellsOutCodes && !!overlay && BlissSVGBuilder.#namesCustomWordCode(overlay.codes ?? []);
    const holdsLostIndicator = parts.some((part) => losesIndicator(part));
    const sources = spellsOutWordCodes || holdsLostIndicator || BlissSVGBuilder.#mayDrawElsewhere(parts, overlay) ? [] : null;
    const spelledOut = BlissSVGBuilder.#spelledOutParts(parts, keepsName, readings, sources);
    const spelled = keepsIndicators && sources ? BlissSVGBuilder.#flaggedAsIndicators(parts, spelledOut, sources) : spelledOut;
    if (!spellsOutWordCodes && !holdsLostIndicator && !sources?.some((path) => path.length > 1)) {
      return { parts: spelled, codes: null };
    }
    return BlissSVGBuilder.#placedAsDrawn(parts, spelled, sources, overlay, readings, losesIndicator, spellsOutWordCodes);
  }

  // `spelled`, the parts #spelledOutParts writes for the stored `parts`, with
  // each part spelled out of a custom indicator marked as one: a part takes
  // the flag, and the `width` where one is stored, of the nearest flagged node
  // on its way down in `sources`, which ends at the node it is written from,
  // so a part that is an indicator itself keeps its own. A reload lays a
  // flagged part out as an indicator, and its handles and `clearIndicators()`
  // treat it as one, as the builder treated the code it came from. A `null`
  // step leads into a shape defined after the build, which stored nothing
  // below it, so the way down ends there; a shape holds no indicator. Sources
  // are recorded wherever a custom indicator is among `parts`
  // (#mayDrawElsewhere).
  static #flaggedAsIndicators(parts, spelled, sources) {
    return spelled.map((part, index) => {
      let node = { parts };
      let indicator = null;
      for (const step of sources[index]) {
        if (step === null) break;
        node = node.parts[step];
        if (node.isIndicator === true) indicator = node;
      }
      return indicator ? { ...part, isIndicator: true, ...(indicator.width !== undefined && { width: indicator.width }) } : part;
    });
  }

  // Whether the parts a save writes for a character could draw anywhere but
  // where the builder drew them, when the save can write what each part is.
  // Only a custom code is spelled out, and a part written as stored keeps its
  // own position; only the indicator layout (the character's own indicators,
  // or the word's `;;` indicators on its head) places a part by what it is
  // written next to. Asked before anything is recorded, so a composition of
  // built-in codes saves as it always did.
  static #mayDrawElsewhere(parts, overlay) {
    return BlissSVGBuilder.#namesCustomCode(parts) && (!!overlay || BlissSVGBuilder.#holdsIndicator(parts));
  }

  // Whether any of `parts` is named by a custom code, the only kind a save
  // spells out.
  static #namesCustomCode(parts) {
    return parts.some((part) => part.codeName && !builtInCodes.has(part.codeName));
  }

  // Whether any of a word's stored `;;` codes is named by a custom code.
  static #namesCustomWordCode(codes) {
    return codes.some((code) => !builtInCodes.has(getBareCode(code)));
  }

  static #holdsIndicator(parts) {
    return parts.some((part) => part.isIndicator === true
      || (Array.isArray(part.parts) && BlissSVGBuilder.#holdsIndicator(part.parts)));
  }

  // `spelled`, the parts a save writes for the stored character `original`,
  // each at a position a reload draws it where the builder drew it: the
  // written parts are read back as a reload reads them, and any part (or, with
  // `overlay`, any of the word's `;;` codes) drawn elsewhere is given its drawn
  // position on the axis that differs. A spelled-out part can be drawn
  // elsewhere because the indicator layout places an indicator by what it is
  // written next to: the base's own anchor, the span of the base it centres
  // over, the row of indicators it sits in, and a custom part's anchor or a
  // compound's own frame is gone once it is spelled out. A coordinate written
  // on an indicator places it in the character whatever the layout would, so
  // the save reloads as drawn in any instance, with or without the definitions.
  // `sources` maps each written part to the stored node it came from (see
  // #spelledOutParts).
  //
  // Returns `{ parts, codes }`: the parts as written, `codes` the overlay's
  // codes where they are written otherwise than stored, else null. Where
  // `spellsOutCodes`, the overlay's custom codes are spelled out
  // (#spelledOutWordCodes): the indicators they draw stay `;;` codes, and any
  // plain part among them, which a `;;` list cannot hold, is written on the
  // character after its base parts, so the codes left in the list still meet
  // the character's own indicators as they did. One placement serves every
  // character of the same structure in one save, which `readings` memoizes as
  // it does the save's other readings: nothing that places a part can change
  // during a save, and each save brings its own `readings` with its own
  // `losesIndicator` and `spellsOutCodes`. The parts handed back are the
  // caller's own, never the memo's.
  static #placedAsDrawn(original, spelled, sources, overlay, readings, losesIndicator, spellsOutCodes) {
    const memoKey = 'placement:' + JSON.stringify([original, overlay], (name, value) => (name === 'key' ? undefined : value));
    if (!readings.has(memoKey)) {
      const storedCodes = overlay?.codes ?? [];
      const wordCodes = spellsOutCodes ? BlissSVGBuilder.#spelledOutWordCodes(storedCodes, readings) : null;
      const startCodes = wordCodes?.codes ?? storedCodes;
      const origins = wordCodes?.origins ?? storedCodes.map((_, stored) => ({ stored, path: [0] }));
      const toHead = wordCodes?.toHead ?? [];
      const at = toHead.length > 0 ? BlissSVGBuilder.#indicatorsStartIn(spelled) : spelled.length;
      const written = [
        ...spelled.slice(0, at).map((part, index) => ({ part, source: sources[index] })),
        ...toHead.map(({ part, stored, path }) => ({ part, origin: { stored, path } })),
        ...spelled.slice(at).map((part, index) => ({ part, source: sources[at + index] })),
      ];
      const placed = BlissSVGBuilder.#placementOf(original, written, overlay, losesIndicator, startCodes, origins);
      const parts = placed?.parts ?? written.map(({ part }) => part);
      const codes = placed?.codes ?? startCodes;
      readings.set(memoKey, {
        moves: spelled.map((part, index) => {
          const placedPart = parts[index < at ? index : index + toHead.length];
          const move = {};
          if (placedPart.x !== part.x) move.x = placedPart.x;
          if (placedPart.y !== part.y) move.y = placedPart.y;
          return Object.keys(move).length > 0 ? move : null;
        }),
        inserted: { at, parts: parts.slice(at, at + toHead.length) },
        codes: codes.length !== storedCodes.length || codes.some((code, index) => code !== storedCodes[index]) ? codes : null,
      });
    }
    const { moves, inserted, codes } = readings.get(memoKey);
    const movedParts = spelled.map((part, index) => (moves[index] ? { ...part, ...moves[index] } : part));
    return {
      parts: [...movedParts.slice(0, inserted.at), ...inserted.parts.map((part) => structuredClone(part)),
        ...movedParts.slice(inserted.at)],
      codes,
    };
  }

  // Where a character's spelled-out parts start its indicators: the first
  // part after the first (the base, whatever it is) stored as an indicator,
  // or the end. A custom indicator spelled out into a plain shape keeps that
  // flag in the JSON, whose reload reads a part written before a base part as
  // an ordinary one; the string writes it as plain ink, where the order of
  // plain parts changes nothing.
  static #indicatorsStartIn(parts) {
    const start = parts.findIndex((part, index) => index > 0 && part.isIndicator === true);
    return start === -1 ? parts.length : start;
  }

  // Where a save writes a character's parts and its word's `;;` codes so a
  // reload draws them as the builder did. The builder's character is laid
  // out once; the written parts are read back and compared in rounds,
  // because a position written on a base part moves the centring of every
  // indicator over it, so one write can move another part. A placement is
  // kept only from a round in which every part and code it can match to the
  // builder's drawing is drawn where the builder drew it. One still moving
  // after the last round is no placement at all: the last guess is
  // unverified, and where the rounds chase each other (a part left of the
  // character's start re-origins every part) it has moved the base off its
  // own position.
  //
  // `written` lists the parts in the order the save writes them, each with
  // what it stands for in the builder's character: `source`, the path to the
  // stored node it was spelled out of (see #spelledOutParts), or `origin`, the
  // place inside one of the word's `;;` codes of a plain part taken off it
  // (see #spelledOutWordCodes). `startCodes` are the overlay's codes as the
  // save writes them, `origins[k]` the stored code written code k comes from
  // and the path to it inside that code's node. A written part or code is
  // compared with what it stands for, or with the semantic root the merge
  // keeps, at their first leaf, the ink: a composite's frame moves as it
  // re-origins its parts, its ink does not. A part the word's `;;` codes
  // replaced is not drawn, so it is placed where the character draws it
  // without them, as it shows once they are cleared.
  //
  // The comparison is made in the character's own frame, so it cannot see a
  // written part move the frame itself. A part `losesIndicator` names is read
  // back as plain ink, which the layout counts as base, so a placement is kept
  // only where each such part the builder drew lies inside the base it drew
  // (#leavesBaseSpan); else the character keeps the spelling it always had.
  // One the codes replaced is not judged: the builder did not draw it, and a
  // reload does wherever it is written. Nor is a part taken off a code, which
  // has no other spelling: where the builder drew it is the nearest a reload
  // can come.
  //
  // The codes are placed as written, whether or not a reload's merge meets
  // the character's own parts with them as the builder's did (a code spelled
  // out can reuse a part a name replaced, or move the semantic root): the
  // default saves never write a custom name. Returns `{ parts, codes }`, or
  // null where no placement is found, and the caller writes the parts and
  // codes as spelled.
  static #placementOf(original, written, overlay, losesIndicator, startCodes, origins) {
    if (written.some(({ part }) => !part.codeName || part.errorCode)) return null;
    const drawnHead = BlissSVGBuilder.#headMergedWith(original, overlay, overlay?.codes ?? []);
    const drawn = BlissSVGBuilder.#characterLayout(drawnHead.parts);
    if (!drawn) return null;
    const drawnParts = new Map();
    const drawnCodes = new Map();
    let drawnRoot;
    drawnHead.roles.forEach((role, index) => {
      const child = drawn.children[index];
      if (role.part !== undefined) drawnParts.set(role.part, child);
      if (role.reused !== undefined) drawnParts.set(role.reused, child);
      if (role.code !== undefined) drawnCodes.set(role.code, child);
      if (role.root) drawnRoot = child;
    });
    const replaced = new Set(drawnHead.replaced);
    const undrawn = replaced.size > 0 ? BlissSVGBuilder.#characterLayout(original) : null;
    // The drawn node `steps` down from `node`. A `null` step leads into a
    // part that was never stored, where nothing can be found.
    const drawnBelow = (node, steps) => {
      if (steps.includes(null)) return undefined;
      let found = node;
      for (const step of steps) found = found?.children[step];
      return found;
    };
    const drawnOfCode = ({ stored, path }) => drawnBelow(drawnCodes.get(stored), path.slice(1));
    const replacedAt = (index) => written[index].source !== undefined && replaced.has(written[index].source[0]);
    const drawnOfPart = (index) => {
      const { source, origin } = written[index];
      if (origin) return drawnOfCode(origin);
      return drawnBelow(replacedAt(index) ? undrawn?.children[source[0]] : drawnParts.get(source[0]), source.slice(1));
    };
    const differs = (value) => Math.abs(value) > 1e-9;
    let parts = written.map(({ part }) => part);
    let codes = startCodes;
    for (let round = 0; round < 5; round++) {
      const read = BlissSVGBuilder.#writtenPartsReadBack(parts, losesIndicator);
      if (!read) return null;
      const reloadHead = BlissSVGBuilder.#headMergedWith(read, overlay, codes);
      const reload = BlissSVGBuilder.#characterLayout(reloadHead.parts);
      if (!reload) return null;
      const layoutPlacesIndicators = BlissSVGBuilder.#layoutPlacesIndicators(reload.children);
      const nextParts = [...parts];
      const nextCodes = [...codes];
      let moved = false;
      reloadHead.roles.forEach((role, index) => {
        const child = reload.children[index];
        const target = role.part !== undefined ? drawnOfPart(role.part)
          : role.code !== undefined ? drawnOfCode(origins[role.code])
            : drawnRoot;
        if (!target) return;
        const want = BlissSVGBuilder.#firstLeafOf(target);
        const have = BlissSVGBuilder.#firstLeafOf(child);
        const delta = { x: want.x - have.x, y: want.y - have.y };
        if (!differs(delta.x) && !differs(delta.y)) return;
        // A coordinate on an indicator the layout places is absolute in the
        // character, so the drawn position is where the layout put its frame
        // plus the difference; any other part sits at its written position.
        const partIndex = role.part ?? role.reused;
        const writtenAt = partIndex !== undefined ? parts[partIndex]
          : role.code !== undefined ? BlissSVGBuilder.#wordCodeReading(codes[role.code]) : undefined;
        if (!writtenAt) return;
        const move = {};
        for (const [axis, offset] of [['x', child.offsetX], ['y', child.offsetY]]) {
          if (differs(delta[axis])) {
            move[axis] = (child.isIndicator && layoutPlacesIndicators ? offset : (writtenAt[axis] ?? 0)) + delta[axis];
          }
        }
        if (partIndex !== undefined) {
          nextParts[partIndex] = { ...parts[partIndex], ...move };
        } else {
          nextCodes[role.code] = BlissSVGBuilder.#wordCodeAt(codes[role.code], { x: writtenAt.x, y: writtenAt.y, ...move });
        }
        moved = true;
      });
      if (!moved) {
        const plainInk = written.flatMap(({ part }, index) =>
          (losesIndicator(part) && !replacedAt(index) ? [drawnOfPart(index)] : []));
        return BlissSVGBuilder.#leavesBaseSpan(drawn, plainInk.filter(Boolean)) ? null : { parts, codes };
      }
      parts = nextParts;
      codes = nextCodes;
    }
    return null;
  }

  // Whether any of `nodes`, drawn in the character `drawn`, lies outside the
  // ink span of that character's base: its parts drawn as no indicator, and
  // always its first part, which the layout reads as the base whatever it is.
  // A part drawn there as an indicator but read back as plain ink counts as
  // base on reload, so outside that span it moves the character's start (left
  // of it, the character re-origins its parts) or widens the character (right
  // of it, every character after it moves), which no position written on it
  // can undo.
  static #leavesBaseSpan(drawn, nodes) {
    const base = drawn.children.filter((child, index) => index === 0 || !child.isIndicator);
    const minX = Math.min(...base.map((child) => child.bounds.minX));
    const maxX = Math.max(...base.map((child) => child.bounds.maxX));
    return nodes.some((node) => node.bounds.minX < minX - 1e-9 || node.bounds.maxX > maxX + 1e-9);
  }

  // A character's parts with the word's `;;` codes merged on, by the render's
  // own merge, and what each merged part stands for: `{ part: i }`, the
  // character's part i kept in front; `{ code: k }`, `codes[k]`; `{ root:
  // true }`, the semantic root the merge keeps; and on either of the last two,
  // `reused: i` where the merge reused the character's part i for it.
  // `replaced` lists the character's parts the codes replaced. Without an
  // overlay, or where the merge leaves the character as it is, every part
  // stands for itself.
  static #headMergedWith(parts, overlay, codes) {
    const ownParts = (merged) => ({ parts: merged, roles: merged.map((_, index) => ({ part: index })), replaced: [] });
    if (!overlay) return ownParts(parts);
    const trace = {};
    const merged = mergeWordIndicatorsOntoHead({ parts }, { ...overlay, codes }, blissElementDefinitions,
      (text) => BlissParser.parse(text), trace);
    if (!trace.applied) return ownParts(merged);
    // The merge keeps the codes that are indicators, in order, with the
    // semantic root first or last; the root is never one of those codes.
    const indicatorCodes = codes.flatMap((code, index) => (filterToIndicators([code], blissElementDefinitions).length > 0 ? [index] : []));
    let next = 0;
    const finalRoles = trace.finalCodes.map((code) => (codes[indicatorCodes[next]] === code ? { code: indicatorCodes[next++] } : { root: true }));
    const roles = merged.slice(0, trace.baseCount).map((_, index) => ({ part: index }));
    for (const { finalIndex, reusedFrom } of trace.indicators) {
      roles.push(reusedFrom === -1 ? finalRoles[finalIndex] : { ...finalRoles[finalIndex], reused: reusedFrom });
    }
    const reused = new Set(trace.indicators.map(({ reusedFrom }) => reusedFrom));
    const replaced = parts.flatMap((_, index) => (index >= trace.baseCount && !reused.has(index) ? [index] : []));
    return { parts: merged, roles, replaced };
  }

  // A character of `parts` laid out as the renderer lays one out: its
  // snapshot, or null where a part cannot be drawn. The spacing between
  // characters cannot reach inside one, so its values do not matter here.
  static #characterLayout(parts) {
    const warnings = [];
    const character = new BlissElement({ parts }, {
      level: 2,
      sharedOptions: { charSpace: 2, wordSpace: 8, letterSpace: 0, warnings },
    });
    return warnings.length === 0 ? character.snapshot() : null;
  }

  // Written parts read back as a reload reads them: their codes and positions,
  // as the string writes them, through the parser, and the indicator flag on
  // each written part the save keeps it on (all but the ones `losesIndicator`
  // names). The parser reads a flag from a code alone, so a plain shape the
  // JSON writes flagged would read back as plain ink, where the JSON's reload
  // lays it out as an indicator. Options are left out, since inside a
  // character only positions move ink. Null where the text does not read back
  // as one character of as many parts.
  static #writtenPartsReadBack(parts, losesIndicator) {
    // An inline text is written between its marks: its part has no code a
    // reader knows it by.
    const codeOf = (part) => (part.codeName === TEXT_PART_CODE ? `!${part.text}!` : part.codeName);
    const text = parts.map((part) => codeOf(part) + BlissSVGBuilder.#positionSuffix(part.x, part.y)).join(';');
    const { groups } = BlissParser.parse(text);
    const glyphs = groups?.length === 1 ? groups[0].glyphs : undefined;
    if (glyphs?.length !== 1 || glyphs[0].parts?.length !== parts.length) return null;
    return glyphs[0].parts.map((read, index) => (parts[index].isIndicator === true && !losesIndicator(parts[index])
      ? { ...read, isIndicator: true } : read));
  }

  // The layout's own test (BlissElement's part classification): it places a
  // character's indicators only where its parts are base parts and then
  // indicators alone. Otherwise every part sits where its position says.
  static #layoutPlacesIndicators(children) {
    const first = children.findIndex((child) => child.isIndicator);
    return first !== -1 && children.slice(first).every((child) => child.isIndicator);
  }

  static #firstLeafOf(node) {
    let leaf = node;
    while (leaf.children.length > 0) leaf = leaf.children[0];
    return leaf;
  }

  // The part one stored `;;` code reads as, its position included.
  static #wordCodeReading(code) {
    return wordIndicatorNode(code, blissElementDefinitions, (text) => BlissParser.parse(text));
  }

  // A word's stored `;;` codes as the default saves write them: a code named
  // by a custom definition is spelled out (#wordCodeSpelling), each indicator
  // it draws written as a `;;` code with that part's options (less what its
  // own code brings) and its position. A plain part among them is taken off
  // the list, which holds indicators only, to be written on the word's head
  // as a plain part, its indicator flag and width dropped (in the JSON too:
  // there an indicator flag would let the codes left in the list replace
  // it). A code with no built-in spelling keeps its name: no built-in code
  // draws what its own function draws, and a definition removed since the
  // build has nothing left to spell.
  //
  // Returns `{ codes, origins, toHead }`, `origins[k]` naming where written
  // code k comes from: `stored`, the stored code's index, and `path`, the way
  // to it inside the part that code draws (`[0]` for that part itself; see
  // #spelledOutParts); `toHead` the parts taken off, each with its `stored`
  // and `path`. Null where no code is spelled out.
  static #spelledOutWordCodes(codes, readings) {
    const written = [];
    const origins = [];
    const toHead = [];
    let spelledOut = false;
    codes.forEach((code, stored) => {
      const spelling = BlissSVGBuilder.#wordCodeSpelling(code, readings);
      if (!spelling) {
        written.push(code);
        origins.push({ stored, path: [0] });
        return;
      }
      spelling.parts.forEach((part, index) => {
        const path = spelling.sources[index];
        if (blissElementDefinitions[part.codeName].isIndicator === true) {
          written.push(BlissSVGBuilder.#wordCodeText(part, readings));
          origins.push({ stored, path });
        } else {
          const plain = { ...part };
          delete plain.isIndicator;
          delete plain.width;
          toHead.push({ part: plain, stored, path });
        }
      });
      spelledOut = true;
    });
    return spelledOut ? { codes: written, origins, toHead } : null;
  }

  // A stored `;;` code named by a custom definition, spelled out as a part
  // named by one is (#spelledOutParts), from the part the overlay draws for
  // it: `{ parts, sources }`, `sources[i]` the way to part i inside that part.
  // Null for a built-in code, which is written as stored, and for a code that
  // spells out into anything but built-in codes.
  static #wordCodeSpelling(code, readings) {
    if (builtInCodes.has(getBareCode(code))) return null;
    const node = BlissSVGBuilder.#wordCodeReading(code);
    if (!node) return null;
    const sources = [];
    const parts = BlissSVGBuilder.#spelledOutParts([node], () => false, readings, sources);
    return parts.length > 0 && parts.every((part) => builtInCodes.has(part.codeName)) ? { parts, sources } : null;
  }

  // Whether the default saves take every one of a word's `;;` codes off its
  // list, each spelling out into plain parts alone (#spelledOutWordCodes).
  // Such a word is written as the flattened save writes it: with no code left
  // in the list, nothing would replace the head's own indicators or drop its
  // semantic root on reload as the codes did.
  static #spellsOutOntoHeadAlone(codes, readings) {
    return codes.length > 0 && codes.every((code) => {
      const spelling = BlissSVGBuilder.#wordCodeSpelling(code, readings);
      return spelling !== null
        && spelling.parts.every((part) => blissElementDefinitions[part.codeName].isIndicator !== true);
    });
  }

  // One spelled-out part written as a `;;` code: its options as a part
  // bracket, less the look its own code brings, then the code and position.
  static #wordCodeText(part, readings) {
    const bracket = serializeOptions(
      BlissSVGBuilder.#withoutLook(part.options, part.options && BlissSVGBuilder.#ownLookOf(part.codeName, readings)));
    const code = part.codeName + BlissSVGBuilder.#positionSuffix(part.x, part.y);
    return bracket ? `${bracket}>${code}` : code;
  }

  // `head`, the character of a word with no designation written that its
  // `;;` codes are drawn on, where a reload of the word as written would
  // carry them onto another one; else -1. `groupStr` is the word as written,
  // its `;;` codes left off, and `glyphArrays[i]` what character i is written
  // as, its code last. The head is picked by code, and a custom code is
  // written as the code it draws, which can rank otherwise: a glyph defined
  // as `B937` ("more") is a head, `B937` itself is skipped as one.
  static #movedHead(head, glyphArrays, groupStr) {
    const { groups } = BlissParser.parse(groupStr);
    if (groups?.length !== 1) return -1;
    const writtenBefore = glyphArrays.slice(0, head).filter((segments) => segments.at(-1)).length;
    return resolveOverlayHeadIndex(groups[0].glyphs) === writtenBefore ? -1 : head;
  }

  // A stored `;;` code at `position`: its option bracket and code as written,
  // the position in the `:x,y` spelling. The code is the last occurrence of
  // its own name, since a position holds no letters and a bracket can.
  static #wordCodeAt(code, { x, y }) {
    const bare = getBareCode(code);
    return code.slice(0, code.lastIndexOf(bare)) + bare + BlissSVGBuilder.#positionSuffix(x, y);
  }

  // One word-level (`;;`) code without its options: the code and its position
  // stay, the position in the `:x,y` spelling. The overlay stores each code as
  // the text it was written as, brackets included, so its options live in the
  // text rather than in a bag. A code named by a definition keeps its name, and
  // with it the options the definition brings, which are part of what the code
  // is, as they are on a part named by one.
  static #wordIndicatorCodeWithoutOptions(code) {
    if (!code.startsWith('[')) return code;
    const node = wordIndicatorNode(code, blissElementDefinitions, (text) => BlissParser.parse(text));
    if (!node) return code;
    return getBareCode(code) + BlissSVGBuilder.#positionSuffix(node.x, node.y);
  }

  // Determine the type of a definition entry.
  // Single source of truth used by getDefinition, listDefinitions,
  // patchDefinition, and #validateReferences.
  static #detectType(def) {
    if (def.isShape) return 'shape';
    if (def.isExternalGlyph) return 'externalGlyph';
    if (def.isBlissGlyph || def.glyphCode) return 'glyph';
    if (def.codeString !== undefined) return 'bare';
    return 'space';
  }

  // The bare-alias discriminator for the preserve-mode base-slot guards: a
  // name whose definition is a pure rename ({codeString} only, no identity)
  // sheds its `;`-siblings on reparse (strict separation), so such a name
  // never heads a multi-part emission; typed names dumb-append and round-trip.
  static #isBareAliasDefinition(def) {
    return !!def && BlissSVGBuilder.#detectType(def) === 'bare';
  }

  // Written-name consult for the glyph-level
  // recording. Walks single-code links from `name`; the name is emittable
  // only when the chain passes a CUSTOM definition with identity (typed
  // shape/glyph/indicator; bare shorthand never qualifies) AND the glyph is a
  // clean instance: it has exactly the parts the name reloads to, and still
  // carries every option key the name supplies. The part match already asks
  // more of the parts than the key check does, so reading every level costs
  // the public JSON nothing it keeps, where the parts below them are gone.
  static #preservedWrittenName(name, glyph, readings) {
    const { parts } = glyph;
    let code = name;
    let identityDef = null;
    const seen = new Set();
    while (!seen.has(code)) {
      seen.add(code);
      if (builtInCodes.has(code)) break;
      const def = Object.prototype.hasOwnProperty.call(blissElementDefinitions, code)
        ? blissElementDefinitions[code] : undefined;
      if (!def || typeof def.codeString !== 'string') break;
      if (def.isBlissGlyph || def.isShape || def.isExternalGlyph
          || def.glyphCode || def.isIndicator === true
          || typeof def.getPath === 'function') {
        identityDef = def;
      }
      const renamed = BlissSVGBuilder.#renamedCode(def.codeString);
      if (!SINGLE_CODE_TOKEN.test(renamed)) break;
      code = renamed;
    }
    if (!identityDef || !Array.isArray(parts)) return null;
    const named = BlissSVGBuilder.#partsNamedBy(name, readings);
    return named && parts.length === named.length
      && BlissSVGBuilder.#startsWithParts(parts, named)
      && BlissSVGBuilder.#keepsNamedOptions(glyph, name, 'glyph', readings) ? name : null;
  }

  // The parser's own reading of `code` alone, so the definition's spelling
  // cannot matter (`[x=2]>S8`, `S8:2` and `S8:2,` are one part). At 'glyph'
  // level it is the one character the code reads as; at 'part' level the part
  // it reads as in a `;` slot, through the scaffold the part methods parse a
  // new part with. The two differ where a name stands for several codes,
  // which alone are several parts of the character and in a slot one part
  // holding them.
  // Null when the code does not read as one character or one part, which a
  // name holding a separator can do: define() accepts one, and the parser
  // splits on the separator before it looks the name up. `readings` memoizes
  // it for one save, during which no definition can change.
  static #readingOf(code, level, readings) {
    const memoKey = `${level}:${code}`;
    if (readings.has(memoKey)) return readings.get(memoKey);
    const { groups } = BlissParser.parse(level === 'part' ? `H;${code}` : code);
    const glyphs = groups?.length === 1 ? groups[0].glyphs : undefined;
    const glyph = glyphs?.length === 1 ? glyphs[0] : undefined;
    let reading = null;
    if (level === 'glyph') {
      if (Array.isArray(glyph?.parts)) reading = glyph;
    } else if (glyph?.parts?.length === 2) {
      reading = glyph.parts[1];
    }
    readings.set(memoKey, reading);
    return reading;
  }

  // Whether `name` written alone draws what it draws as the one part of a
  // character, read in a `;` slot. A typed definition and an alias of one
  // code read alike, a slot reading an alias through every link it renames as
  // the name standing alone does; an alias of several codes is the
  // character's parts alone but one part holding them in a slot, which can
  // group them differently. Drawn, not derived, so no rule about which names
  // read alike can drift from the renderer.
  static #readsAloneAsInSlot(name, readings) {
    const memoKey = `alone:${name}`;
    if (!readings.has(memoKey)) {
      readings.set(memoKey, new BlissSVGBuilder(name).svgCode === new BlissSVGBuilder(`;${name}`).svgCode);
    }
    return readings.get(memoKey);
  }

  // Whether a part is refused where it stands: it states a refusal, or it
  // names a code nothing defines.
  static #isRefusedPart(part) {
    return part.error !== undefined || part.errorCode !== undefined
      || (part.codeName !== TEXT_PART_CODE && !Object.hasOwn(blissElementDefinitions, part.codeName));
  }

  // Whether `token`, the parts of a character as a save writes them, the first
  // of them refused, reloads written alone as it does behind a `;`: the same
  // picture and the same reports. A refused part draws nothing either way, so
  // the reports are what tells a kerning marker from an unknown code. Read,
  // not derived, as #readsAloneAsInSlot is.
  static #reloadsAloneAsInSlot(token, readings) {
    const memoKey = `refused:${token}`;
    if (!readings.has(memoKey)) {
      const shown = (input) => {
        const builder = new BlissSVGBuilder(input);
        return JSON.stringify([builder.svgCode, builder.warnings.map(({ code, source }) => [code, source])]);
      };
      readings.set(memoKey, shown(token) === shown(`;${token}`));
    }
    return readings.get(memoKey);
  }

  // The parts a custom name reloads to as a character, or null.
  static #partsNamedBy(name, readings) {
    return BlissSVGBuilder.#readingOf(name, 'glyph', readings)?.parts ?? null;
  }

  // Whether an element written by its custom name still carries every option
  // key that reading the name back supplies, each level against the same
  // level of the element: a key the name puts on a part is not carried by the
  // character holding it. A name that fails would bring the key back on
  // reload, so the element is spelled out instead. Presence, not value: an
  // override keeps the name, and the name reloads the override. A name that
  // does not read as one element cannot vouch for anything, so it fails.
  //
  // `levels` is how far down the save's route reads the name back. The string
  // writes the name alone, so reading it back restores every level it reaches
  // (Infinity). The public JSON writes a character's parts out beside its
  // name, so the name restores only the character's own options there (0),
  // and each part is judged by its own name.
  //
  // Only custom names are asked about. A built-in is never spelled out, and a
  // shape drawn by its own function has nothing to spell out into.
  static #keepsNamedOptions(node, name, level, readings, levels = Infinity) {
    const reading = BlissSVGBuilder.#readingOf(name, level, readings);
    return !!reading && BlissSVGBuilder.#carriesKeysOf(node, reading, levels);
  }

  // Whether `node` holds a value for every key `reading` holds, at its own
  // level and then, `levels` deep, part by part below it. A part the element
  // no longer has carries nothing. A part with no parts array is written by
  // its name, which brings its inner parts back whatever this answers.
  //
  // At the element's own level a value is held when the string writes it,
  // beside the name, so a `false` there is held like any override. Below it the
  // string writes the name alone, so a key set to `false` there is a default
  // left out that the name would bring back, and is not held.
  static #carriesKeysOf(node, reading, levels, below = false) {
    const writtenKeys = (bag) => Object.entries(bag ?? {})
      .filter(([key, value]) => (below ? value !== false : writesOptionValue(key, value)))
      .map(([key]) => programmaticOptionKey(key));
    const held = new Set(writtenKeys(node?.options));
    if (!writtenKeys(reading.options).every((key) => held.has(key))) return false;
    const parts = node ? node.parts : [];
    if (levels === 0 || !Array.isArray(parts)) return true;
    return (reading.parts ?? []).every((part, i) => BlissSVGBuilder.#carriesKeysOf(parts[i], part, levels - 1, true));
  }

  // Whether `parts` begins with `named`, part for part, judged on the written
  // anatomy rather than on text: comparing a glyph with the text of its
  // definition read every spelling the save does not reproduce as a change
  // (`[x=2]>S8` against `S8:2`, `stroke-width` against the published
  // `strokeWidth`), and silently dropped the name.
  //
  // Axis PRESENCE counts: an axis the definition never wrote is a change even
  // at 0, because only the layout knows whether it is inert, and a kept name is
  // the one direction that can move ink. Nested parts are not compared, since
  // a part's own name writes them back on every save whatever this answers.
  //
  // A part that holds a text draws that text and has no code to follow: the
  // name it is written by leads to no definition a code names, so two such
  // parts are the same where their texts are.
  static #startsWithParts(parts, named) {
    if (parts.length < named.length) return false;
    return named.every((part, i) => {
      const candidate = parts[i];
      const sameDrawn = candidate.text !== undefined || part.text !== undefined
        ? candidate.text === part.text
        : BlissSVGBuilder.#drawnCode(candidate.codeName) === BlissSVGBuilder.#drawnCode(part.codeName);
      return sameDrawn
        && candidate.x === part.x && candidate.y === part.y
        && BlissSVGBuilder.#optionsKey(candidate.options) === BlissSVGBuilder.#optionsKey(part.options);
    });
  }

  // The code a part draws, following single-code links to their end, which is
  // how the parser reads a single-code rename. The preserve strip renames a
  // part back to the alias it was written as, and only where the part's
  // context allows it, while a part rebuilt from a save may carry no record of
  // the alias at all, so the names as they stand would read one part as two.
  static #drawnCode(code) {
    const seen = new Set();
    while (!seen.has(code)) {
      seen.add(code);
      const written = Object.prototype.hasOwnProperty.call(blissElementDefinitions, code)
        ? blissElementDefinitions[code].codeString : undefined;
      const next = typeof written === 'string' ? BlissSVGBuilder.#renamedCode(written) : undefined;
      if (typeof next !== 'string' || !Object.prototype.hasOwnProperty.call(blissElementDefinitions, next)) break;
      code = next;
    }
    return code;
  }

  // An options bag in a form two bags can be compared in: each name under the
  // spelling toJSON publishes it with, so a bag toJSON has already published
  // (`strokeWidth`) meets one still stored (`stroke-width`), and in no
  // particular order, since a bag has none. Publication rather than name
  // resolution: both bags were admitted already, so nothing here is ingest.
  // The runtime `key` names an element and draws nothing, so it is left out:
  // every save strips it, and an object can carry one on any part.
  static #optionsKey(options) {
    return Object.entries(options ?? {})
      .filter(([key]) => key !== 'key')
      .map(([key, value]) => `${programmaticOptionKey(key)}=${serializeOptionValue(value)}`)
      .sort()
      .join(';');
  }

  // A rename chain is pure when every link is a single bare token down to a
  // built-in, primitive, or unknown end, or to a definition with an identity
  // of its own (a typed glyph, shape or indicator), which holds its anatomy
  // as the part's parts, however many codes it has. A decorated custom
  // anatomy (coordinates, options, or several parts) dissolves its state INTO
  // the parsed part, so restoring the written name onto a decorated part
  // would re-emit that state as instance decoration and shift the reparse.
  // A link that places the code it renames (`RED:1,0`) is pure too: the part
  // records the position such links add (#positionAtUse).
  static #renameChainIsPure(name) {
    let code = name;
    const seen = new Set();
    while (!builtInCodes.has(code)) {
      if (seen.has(code)) return false;
      seen.add(code);
      const def = Object.prototype.hasOwnProperty.call(blissElementDefinitions, code)
        ? blissElementDefinitions[code] : undefined;
      if (!def || typeof def.codeString !== 'string') return true;
      if (!BlissSVGBuilder.#isBareAliasDefinition(def)) return true;
      const renamed = BlissSVGBuilder.#renamedCode(def.codeString).replace(COORD_SUFFIX_PATTERN, '');
      if (!SINGLE_CODE_TOKEN.test(renamed)) return false;
      code = renamed;
    }
    return true;
  }

  // The position written where a name was used, for a part the name places
  // (`_aliasPosition`, the position its links add): the part's own, less
  // theirs, an axis they place left unset where nothing is left on it, as the
  // name sets that axis wherever it is used. Null where the part has lost an
  // axis the name places, since no use of the name leaves it unset.
  static #positionAtUse(part) {
    const placed = part._aliasPosition ?? {};
    const used = { x: part.x, y: part.y };
    for (const axis of ['x', 'y']) {
      if (placed[axis] === undefined) continue;
      if (part[axis] === undefined) return null;
      const rest = BlissSVGBuilder.#addendOf(part[axis], placed[axis]);
      used[axis] = rest === 0 ? undefined : rest;
    }
    return used;
  }

  // The shortest number that, added to `placed`, gives `total` again: the
  // position written beside one a name's links add, without the binary
  // rounding their sum carries (0.2 written beside a link's 0.1 is placed at
  // 0.30000000000000004, and that less 0.1 is 0.20000000000000004). Seventeen
  // significant digits give back any double, so the search ends there.
  static #addendOf(total, placed) {
    const rest = total - placed;
    for (let digits = 1; digits <= 17; digits++) {
      const candidate = Number(rest.toPrecision(digits));
      if (candidate + placed === total) return candidate;
    }
    return rest;
  }

  // The code a definition's code string renames, read behind the character
  // brackets leading it: such a bracket is the definition's own options, as its
  // defaultOptions are, so it does not turn a rename into a composition. The
  // same reading the alias resolution and the parser make. A caption block
  // is the definition's own caption, and no more part of the code.
  static #renamedCode(codeString) {
    return peelCharacterBrackets(judgedCodeString(codeString)).body;
  }

  // Check if a codeString references only allowed types. An inline text is
  // letters, which are external glyphs, and names no code to look up.
  static #validateReferences(code, codeString, allowedTypes) {
    const [text] = allowedTypes.includes('externalGlyph') ? [] : textsOf(codeString);
    if (text) {
      return `"${code}": cannot reference externalGlyph "${text.written}". Allowed types: ${allowedTypes.join(', ')}`;
    }
    const refs = BlissSVGBuilder.#extractReferencedCodes(codeString);
    for (const ref of refs) {
      if (ref === code) {
        return `"${code}": circular reference (references itself)`;
      }
      const def = blissElementDefinitions[ref];
      const type = def && BlissSVGBuilder.#detectType(def);
      if (!type) continue; // Unknown codes will fail at parse time
      if (!allowedTypes.includes(type)) {
        return `"${code}": cannot reference ${type} "${ref}". Allowed types: ${allowedTypes.join(', ')}`;
      }
    }
    return null;
  }

  // Detect circular references via depth-first traversal
  static #hasCircularReference(code, codeString) {
    const visited = new Set();
    const walk = (refs) => {
      for (const ref of refs) {
        if (ref === code) return true;
        if (visited.has(ref)) continue;
        visited.add(ref);
        const def = blissElementDefinitions[ref];
        if (def?.codeString) {
          const subRefs = BlissSVGBuilder.#extractReferencedCodes(def.codeString);
          if (walk(subRefs)) return true;
        }
      }
      return false;
    };
    return walk(BlissSVGBuilder.#extractReferencedCodes(codeString));
  }

  // Deferred validation of forward references: define() accepts
  // a codeString that references a not-yet-defined code, so the
  // indicator-bake guard can be bypassed by definition ORDER — the
  // glyph registers while its reference is unknown, and a later define/patch
  // makes that reference an indicator. This scan runs at that later moment,
  // the completing call: with `code` about to become `newEntry`, every
  // custom glyph definition (not itself a compound indicator) is re-checked
  // for a reference that would now resolve to an indicator (through
  // pure-rename aliases too, so a bare-alias completion cannot slip
  // through). A conflict rejects the COMPLETING call and changes nothing:
  // either definition order ends in the same refusal.
  static #assertNoIndicatorBakeDependents(callName, code, newEntry) {
    const view = { ...blissElementDefinitions, [code]: newEntry };
    const dependents = [];
    for (const [depCode, depDef] of Object.entries(blissElementDefinitions)) {
      if (depCode === code) continue;
      if (depDef.isBlissGlyph !== true || depDef.isIndicator === true || typeof depDef.codeString !== 'string') continue;
      const refs = BlissSVGBuilder.#extractReferencedCodes(depDef.codeString);
      const bakes = refs.some(ref => {
        const refDef = Object.prototype.hasOwnProperty.call(view, ref) ? view[ref] : undefined;
        return refDef !== undefined && resolveEffectiveDefinition(refDef, view)?.isIndicator === true;
      });
      if (bakes) dependents.push(depCode);
    }
    if (dependents.length > 0) {
      const plural = dependents.length > 1 ? 's' : '';
      const list = dependents.map(d => `"${d}"`).join(', ');
      throw new Error(`${callName}("${code}"): making "${code}" an indicator would make the glyph definition${plural} ${list} bake an indicator, a state define() rejects. Remove or redefine the dependent definition${plural} first, then define "${code}".`);
    }
  }

  // Word-internal coordinate guard shared by #defineBare and patchDefinition
  // (coordinate ownership: coordinates belong at the usage site, never baked
  // into a portable word alias). Kerning markers (RK:/AK:) are spacing, not
  // coordinates, so their `:` values are exempt (GH #36 false-positive fix).
  // `codeString` is the resolved view the guard judges; `written` is what
  // the caller wrote, asked only for the words of the refusal.
  static #assertNoWordInternalCoordinates(callName, code, codeString, written) {
    if (!codeString.includes('/')) return;
    const segments = codeString.split(/[/;]/).filter(Boolean);
    const hasCoords = segments.some(seg => !/^(?:RK|AK)(?::|$)/.test(seg) && WRITTEN_COORDINATE_PATTERN.test(seg));
    if (hasCoords) {
      const text = BlissSVGBuilder.#wordTextOf(written);
      const why = text ? `"${text}" is one character for each of its letters` : 'containing /';
      throw new Error(`${callName}("${code}"): word definitions (${why}) cannot have internal coordinates. Move coordinates to the usage site.`);
    }
  }

  // An SP segment in a stored codeString can never resolve: SP has meaning
  // only at the top level, where punctuation context turns it into TSP/QSP.
  // `/SP/` is written sugar for `//`, so a definition using it normalizes to
  // the `//` form silently.
  static #normalizeSpaceSegments(written) {
    // What an option bracket, a text or a caption block holds is not code: an
    // `/SP/` in it stays as written. Nothing can be set aside in a code
    // string that holds a reserved character, so there a quote mark may wrap
    // a value the split would cut: such a code string is left as written.
    const { code: codeString, restore } = withContentSetAside(written);
    if (!codeString.includes('/')) return written;
    if (withoutReservedMarks(written) !== written && /["']/.test(written)) return written;
    const segments = codeString.split('/');
    const normalized = [];
    for (let i = 0; i < segments.length; i++) {
      if (segments[i] === 'SP') {
        normalized.push('');
        // An interior SP sits between two real slashes, so one empty segment
        // reproduces `//`; an edge SP has only one neighboring slash, so it
        // needs a second empty segment or the space silently vanishes
        // (`SP/B291` must store `//B291`, not `/B291`).
        if (i === 0 || i === segments.length - 1) normalized.push('');
      } else {
        normalized.push(segments[i]);
      }
    }
    return restore(normalized.join('/'));
  }

  // ── Private define helpers ──────────────────────────────────────

  static #defineShape(code, definition, codeString, options = {}, warnings) {
    BlissSVGBuilder.#validateCode(code);

    const hasGetPath = typeof definition?.getPath === 'function';
    const hasCodeString = typeof codeString === 'string' && codeString.trim().length > 0;

    if (!hasGetPath && !hasCodeString) {
      throw new Error(`define("${code}"): shape requires either "getPath" (function) or "codeString" (non-empty, non-whitespace string).`);
    }

    if (hasGetPath) {
      if (typeof definition.width !== 'number' || !isFinite(definition.width)) {
        throw new Error(`define("${code}"): "width" must be a finite number.`);
      }
      if (typeof definition.height !== 'number' || !isFinite(definition.height)) {
        throw new Error(`define("${code}"): "height" must be a finite number.`);
      }
    }

    // Shapes can only reference other shapes
    if (hasCodeString) {
      const refError = BlissSVGBuilder.#validateReferences(code, codeString, ['shape']);
      if (refError) throw new Error(`define(${refError})`);
      if (BlissSVGBuilder.#hasCircularReference(code, codeString)) {
        throw new Error(`define("${code}"): circular reference detected`);
      }
      // A shape is a single character; `/` and `//` are word separators, so a
      // `/`-bearing codeString is a word, not a shape. Define a word as a bare
      // alias (omit type:"shape"). (Strict Indicator Separation.)
      if (judgedCodeString(codeString).includes('/')) {
        throw new Error(`define("${code}"): a shape definition cannot be a multi-character word (its codeString contains "/"). Define a word as a bare alias (omit type:"shape").`);
      }

      // `;;` is a word-level indicator (a word property); a shape is a single
      // character, so it cannot carry one. (Strict Indicator Separation.)
      if (judgedCodeString(codeString).includes(';;')) {
        throw new Error(`define("${code}"): a shape definition cannot contain a word-level indicator (";;"); a shape is a single character.`);
      }
    }

    BlissSVGBuilder.#assertReplaceable(code, options);

    const entry = { isShape: true };

    if (hasGetPath) {
      entry.getPath = definition.getPath;
      entry.width = definition.width;
      entry.height = definition.height;
      if (definition.x !== undefined) entry.x = definition.x;
      if (definition.y !== undefined) entry.y = definition.y;
      if (definition.extraPathOptions) entry.extraPathOptions = definition.extraPathOptions;
    } else {
      entry.codeString = codeString;
    }

    if (definition.defaultOptions && typeof definition.defaultOptions === 'object') {
      // Snapshot ONCE, validate the snapshot, store the SAME snapshot: the
      // guard must judge exactly what the registry keeps, or an accessor /
      // Proxy could show one set of keys to validation and another to storage.
      const defaultOptionsSnapshot = { ...definition.defaultOptions };
      if (Object.keys(defaultOptionsSnapshot).length > 0) {
        BlissSVGBuilder.#assertDefaultOptionsDescribeTheCharacter('define', code, defaultOptionsSnapshot);
        entry.defaultOptions = BlissSVGBuilder.#toCuratedSpelling(defaultOptionsSnapshot, code, warnings);
      }
    }

    if (!hasGetPath) {
      BlissSVGBuilder.#assertOwnBracketDescribesTheCharacter('define', code, entry.codeString);
      BlissSVGBuilder.#assertCodeStringReadable('define', code, 'shape', entry);
    }

    blissElementDefinitions[code] = entry;
  }

  // `define()` and `patchDefinition()` are JavaScript entry points, so camelCase
  // is their spelling of the curated vocabulary, exactly as it is the
  // constructor's, `addGlyph`'s and the handle setters'. They translate it the
  // same way and by the same gate: only names the library owns in BOTH spellings
  // are touched, because hyphenating an arbitrary name is a guess that would
  // destroy `preserveAspectRatio` and every camelCase data attribute.
  //
  // Runs AFTER the defaultOptions guard, on the object that guard judged, for two
  // reasons. The guard's error must name the spelling the caller typed, or it
  // tells them to fix a key they never wrote; and translating first could not
  // smuggle anything past it anyway, since it already tests both spellings.
  //
  // A loss is reported here for the same reason it is reported at every other
  // ingest site: a definition's defaults reach a composition as authored
  // options, so a value refused there must be refused here too, and a value
  // displaced by a second spelling of its name is gone just as quietly. This
  // bag had no route out until the spelling report needed one, so `define()`
  // and `patchDefinition()` grew one rather than folding the report into
  // `errors`, which would claim the definition was refused when it is
  // registered and usable. Both reports name the code because one `define()`
  // call can carry many, and the caller otherwise cannot tell which definition
  // the lost value came from.
  static #toCuratedSpelling(defaultOptions, code, warnings) {
    const translated = {};
    const warn = warnings
      ? (w) => warnings.push({ ...w, message: `"${code}": ${w.message}` })
      : undefined;
    for (const [key, value] of admitOptions(Object.entries(defaultOptions), warn)) {
      translated[key] = value;
    }
    return translated;
  }

  // A definition says what a character IS, and its defaultOptions attach to
  // every use of it, at character or part level depending on how the use is
  // written. So a key can be a default only if it means the same thing at every
  // use, and five kinds cannot:
  // - A builder-canvas (global-only) key and a layer key (but an element
  //   background's) act on the whole SVG, so they are inert at every use, and
  //   a ;; overlay stores the definition NAME, so no parse boundary would ever
  //   report them.
  // - A position or kerning key says where ONE use sits: in its parent, or
  //   after its neighbour. As a default neither had one meaning. Kerning
  //   applied where the definition stood as a character and was saved as a
  //   misplaced bracket where it stood as a part, and a position beat the
  //   coordinate the author wrote at the use site.
  // - `key` identifies one element, so as a default every use claims the same.
  // - A caption belongs to a word, so as a default it would stand on every use
  //   of the definition, where nothing draws it.
  // Refused at the source, like the codeString guards, in the spelling the
  // caller typed. The translation to the stored spelling runs after this guard,
  // so a canvas key is checked in both spellings and a use-site key by the name
  // it will be stored under.
  //
  // `subject` names where the options were written: `defaultOptions`, or the
  // character bracket leading a code string, which is the definition's own
  // options too and so is judged by this same guard. A caption is the one
  // difference between the two (`inCodeString`): a code string is read as any
  // input is, and there a caption written on a character, in a bracket or as
  // a block, is kept and reported at each build, so it is not refused.
  static #assertDefaultOptionsDescribeTheCharacter(callName, code, defaultOptions, subject = 'defaultOptions', inCodeString = false) {
    for (const key of Object.keys(defaultOptions)) {
      // Trim before matching: the serializer emits a padded key as
      // '[ margin=2]' and #parseOptions reads that as plain 'margin', so a
      // whitespace-padded spelling IS the global-only key at the next
      // boundary.
      const normalized = key.trim();
      // A key must be a well-formed option name at all (camelCase names pass
      // the same test): anything else — '=', ';', brackets, inner spaces —
      // would smuggle arbitrary option text into the serialized bracket,
      // where the parser can read a key this guard never saw
      // ('margin=2;color' emits as '[margin=2;color=red]').
      if (!isSafeAttributeName(normalized)) {
        throw new Error(`${callName}("${code}"): ${subject} cannot include "${key}": it is not a valid option name.`);
      }
      // The two internal names have no curated kebab twin, so neither spelling
      // test below can see that they mean `crop`, which IS global-only:
      // `camelToKebab` gives `auto-vertical`, which is not an option at all.
      // Resolved through the same lookup the options pass uses, or the guard
      // refuses `crop` while accepting two spellings of it — and an accepted one
      // is stored, is inert here exactly as `crop` would be, and then reports
      // MISPLACED_OPTION_SPELLING at render naming a remedy this guard refuses.
      const internalOnly = INTERNAL_ONLY_SPELLINGS.get(normalized);
      const meant = internalOnly ? internalOnly.split('=')[0] : normalized;
      if (GLOBAL_ONLY_OPTION_KEYS.has(meant) || GLOBAL_ONLY_OPTION_KEYS.has(camelToKebab(meant))) {
        const named = internalOnly
          ? `"${key}", the library's internal name for the global-only option "${internalOnly}"`
          : `the global-only option "${key}"`;
        throw new Error(`${callName}("${code}"): ${subject} cannot include ${named}; it configures the whole SVG and would be inert on a definition. Set it in the global bracket ([...]||) or the builder options instead.`);
      }
      // Same reasoning one step along: a layer key targets a layer of the whole
      // SVG, so it is inert wherever a definition's defaults attach. An element
      // background's is not: it styles the backgrounds inside the element it
      // is written on, so as a default it means the same thing at every use.
      if (isLayerAttributeKey(normalized) && !isElementLayerKey(normalized)) {
        throw new Error(`${callName}("${code}"): ${subject} cannot include the layer option "${key}"; it targets a layer of the whole SVG and would be inert on a definition. Set it in the global bracket ([...]||) or the builder options instead.`);
      }
      // The stored name is the one that acts where the definition is used, and
      // it is not always the typed one: `X` is stored as `x`.
      const stored = canonicalOptionKey(normalized);
      if (stored === 'x' || stored === 'y') {
        throw new Error(`${callName}("${code}"): ${subject} cannot include the position option "${key}"; a position says where one use of a character sits, not what the character is. Set it where the code is used instead, as a coordinate (${code}:x,y) or the ${stored} option on that element.`);
      }
      if (Object.hasOwn(KERNING_OPTION_KEYS, stored)) {
        throw new Error(`${callName}("${code}"): ${subject} cannot include the kerning option "${key}"; kerning is the gap before one use of a character, not part of what the character is. Set it where the code is used instead, with an RK:/AK: marker before it or in that character's options, or in the kerningRules of the character before it when the gap depends on the pair.`);
      }
      if (stored === 'key') {
        throw new Error(`${callName}("${code}"): ${subject} cannot include "${key}"; a key identifies one element, so every use of the definition would share it. Set it on the element where the code is used instead.`);
      }
      if (!inCodeString && Object.hasOwn(BlissSVGBuilder.#CAPTION_KEY_HOMES, stored)) {
        throw new Error(`${callName}("${code}"): ${subject} cannot include the caption option "${key}"; a caption belongs to a word, not to a character, so no use of the definition would act on it. Set it on the word where the code is used instead ([${stored}=...]|).`);
      }
    }
  }

  // A character bracket leading a code string that draws one character is the
  // definition's own options, as its defaultOptions are, so the same guard
  // judges its keys, in the spelling the author wrote them. The parser says
  // which bracket that is, so define() and every use agree: over a word the
  // bracket stays its first character's, decoration the use reports.
  static #assertOwnBracketDescribesTheCharacter(callName, code, codeString) {
    const written = BlissParser.ownBracketEntries(codeString);
    if (!written) return;
    BlissSVGBuilder.#assertDefaultOptionsDescribeTheCharacter(
      callName, code, Object.fromEntries(written), 'the character bracket leading its codeString', true);
  }

  static #defineGlyph(code, definition, codeString, options = {}, warnings) {
    BlissSVGBuilder.#validateCode(code);

    if (typeof codeString !== 'string' || codeString.trim().length === 0) {
      throw new Error(`define("${code}"): "codeString" must be a non-empty, non-whitespace string.`);
    }

    // A glyph is a single character; `/` and `//` are word separators, so a
    // `/`-bearing codeString is a word, not a glyph. Define a word as a bare
    // alias (omit type:"glyph"). (Strict Indicator Separation.)
    if (judgedCodeString(codeString).includes('/') || BlissSVGBuilder.#wordTextOf(codeString)) {
      throw new Error(`define("${code}"): a glyph definition cannot be a multi-character word (${BlissSVGBuilder.#wordReasonOf(codeString)}). Define a word as a bare alias (omit type:"glyph").`);
    }

    // `;;` is a word-level indicator (a word property); a glyph is a single
    // character, so it cannot carry one. (Strict Indicator Separation.)
    if (judgedCodeString(codeString).includes(';;')) {
      throw new Error(`define("${code}"): a glyph definition cannot contain a word-level indicator (";;"); a glyph is a single character. Apply a word indicator at the use site (WORD;;INDICATOR).`);
    }

    // Glyphs can reference other glyphs, shapes and letters (external glyphs),
    // but not bare aliases
    const refError = BlissSVGBuilder.#validateReferences(code, codeString, ['glyph', 'shape', 'externalGlyph']);
    if (refError) throw new Error(`define(${refError})`);
    if (BlissSVGBuilder.#hasCircularReference(code, codeString)) {
      throw new Error(`define("${code}"): circular reference detected`);
    }

    // A glyph is a base character or a compound indicator, never a
    // base+indicator combo. Reject a glyph def (not flagged isIndicator) that
    // bakes in an indicator part; define such combos as bare aliases instead.
    if (definition.isIndicator !== true) {
      const refs = BlissSVGBuilder.#extractReferencedCodes(codeString);
      if (refs.some(ref => blissElementDefinitions[ref]?.isIndicator === true)) {
        throw new Error(`define("${code}"): a glyph definition cannot bake in an indicator. Define a base+indicator combination as a bare alias (omit type:"glyph"), attach the indicator at the use site (BASE;INDICATOR), or flag a compound indicator with isIndicator:true.`);
      }
    }

    BlissSVGBuilder.#assertReplaceable(code, options);

    const entry = {
      codeString,
      glyphCode: code,
      isBlissGlyph: true
    };
    if (definition.isIndicator === true) entry.isIndicator = true;
    if (typeof definition.anchorOffsetX === 'number' && isFinite(definition.anchorOffsetX)) {
      entry.anchorOffsetX = definition.anchorOffsetX;
    }
    if (typeof definition.anchorOffsetY === 'number' && isFinite(definition.anchorOffsetY)) {
      entry.anchorOffsetY = definition.anchorOffsetY;
    }
    if (typeof definition.width === 'number' && isFinite(definition.width)) {
      entry.width = definition.width;
    }
    if (definition.kerningRules && typeof definition.kerningRules === 'object') {
      entry.kerningRules = { ...definition.kerningRules };
    }
    if (definition.shrinksPrecedingWordSpace === true) {
      entry.shrinksPrecedingWordSpace = true;
    }
    if (definition.defaultOptions && typeof definition.defaultOptions === 'object') {
      // Snapshot ONCE, validate the snapshot, store the SAME snapshot: the
      // guard must judge exactly what the registry keeps, or an accessor /
      // Proxy could show one set of keys to validation and another to storage.
      const defaultOptionsSnapshot = { ...definition.defaultOptions };
      if (Object.keys(defaultOptionsSnapshot).length > 0) {
        BlissSVGBuilder.#assertDefaultOptionsDescribeTheCharacter('define', code, defaultOptionsSnapshot);
        entry.defaultOptions = BlissSVGBuilder.#toCuratedSpelling(defaultOptionsSnapshot, code, warnings);
      }
    }

    BlissSVGBuilder.#assertOwnBracketDescribesTheCharacter('define', code, entry.codeString);

    if (entry.isIndicator === true) {
      BlissSVGBuilder.#assertNoIndicatorBakeDependents('define', code, entry);
    }

    BlissSVGBuilder.#assertCodeStringReadable('define', code, 'glyph', entry);

    blissElementDefinitions[code] = entry;
  }

  static #defineExternalGlyph(code, definition, options = {}, warnings) {
    BlissSVGBuilder.#validateCode(code);

    if (typeof definition?.getPath !== 'function') {
      throw new Error(`define("${code}"): "getPath" must be a function.`);
    }
    if (typeof definition.width !== 'number' || !isFinite(definition.width)) {
      throw new Error(`define("${code}"): "width" must be a finite number.`);
    }
    if (typeof definition.char !== 'string' || definition.char.length === 0) {
      throw new Error(`define("${code}"): "char" must be a non-empty string.`);
    }

    BlissSVGBuilder.#assertReplaceable(code, options);

    const entry = {
      getPath: definition.getPath,
      width: definition.width,
      char: definition.char,
      isExternalGlyph: true
    };
    if (typeof definition.y === 'number') entry.y = definition.y;
    if (typeof definition.height === 'number') entry.height = definition.height;
    if (definition.kerningRules && typeof definition.kerningRules === 'object') {
      entry.kerningRules = { ...definition.kerningRules };
    }
    if (definition.defaultOptions && typeof definition.defaultOptions === 'object') {
      // Snapshot ONCE, validate the snapshot, store the SAME snapshot: the
      // guard must judge exactly what the registry keeps, or an accessor /
      // Proxy could show one set of keys to validation and another to storage.
      const defaultOptionsSnapshot = { ...definition.defaultOptions };
      if (Object.keys(defaultOptionsSnapshot).length > 0) {
        BlissSVGBuilder.#assertDefaultOptionsDescribeTheCharacter('define', code, defaultOptionsSnapshot);
        entry.defaultOptions = BlissSVGBuilder.#toCuratedSpelling(defaultOptionsSnapshot, code, warnings);
      }
    }

    blissElementDefinitions[code] = entry;
  }

  // Resolution VIEW of a codeString, for validation only — never stored
  // (store-as-written: definition content keeps
  // bare-alias references verbatim and the parser resolves them late).
  // Replaces bare alias tokens with their resolved codeString, repeating
  // until no more aliases remain (up to depth 50), so a guard can judge
  // what a reference chain would deliver (the word-internal-coordinate
  // guard in #defineBare and patchDefinition).
  // Head-marker contract: marked invocations (ALIAS^) and aliases whose
  // codeString carries a ^ designation stay as references, so the parser
  // resolves the marker in its own word-string scope (rules 2 and 4).
  // Inlining them would silently rebind the marker to a different scope.
  static #resolveBareAliases(codeString) {
    let resolved = judgedCodeString(codeString);
    for (let depth = 0; depth < 50; depth++) {
      let changed = false;
      // \w+ (not letter-first): define() accepts digit-leading names (the
      // Blissary-ID pattern, e.g. '1219'), so aliases to them must resolve
      // like any other single-code rename. The lookbehind/
      // lookahead boundaries keep coordinate and kerning values (after ':')
      // out of reach.
      resolved = resolved.replace(
        /(?<=^|[/;])(\w+)(?=$|[/;:])/g,
        (match, token) => {
          const def = blissElementDefinitions[token];
          const code = def?.codeString && judgedCodeString(def.codeString);
          if (code && !code.includes('^')
              && !def.isBlissGlyph && !def.isShape && !def.isExternalGlyph && !def.glyphCode) {
            changed = true;
            return code;
          }
          return match;
        }
      );
      if (!changed) break;
    }
    return resolved;
  }

  /**
   * Part-merge operand check (reuses the runtime predicate via the parser):
   * true if the codeString uses a composed unflagged alias as a non-leading
   * ;-part, which the parser flags COMPOSITE_AS_PART. Run on the written
   * codeString — the form that gets stored (store-as-written).
   * Parse failures (e.g. a circular reference) are not this check's concern.
   */
  static #hasCompositePartViolation(codeString) {
    let parsed;
    try {
      parsed = BlissParser.parse(codeString);
    } catch {
      return false;
    }
    for (const group of parsed.groups ?? []) {
      for (const glyph of group.glyphs ?? []) {
        for (const part of glyph.parts ?? []) {
          if (part.errorCode === 'COMPOSITE_AS_PART') return true;
        }
      }
    }
    return false;
  }

  // The name a definition is read under while it is judged. Not the
  // definition's own name: define() accepts names the DSL cannot spell
  // (`C8:.`, `A/B`), and reading one of those would judge the name instead of
  // the code string.
  static #READING_STAND_IN = '_definition-being-read_';

  // Refuses a code string whose content no use of the definition could draw,
  // judged by the one reader every use runs: the entry about to be stored is
  // read the way written input reads a code, at every depth its references
  // reach. Content is what fails:
  // - a code whose `:x,y` suffix the reader cannot read (MALFORMED_COORDINATES),
  //   which fails its whole character at every use;
  // - a kerning marker read as a part: RK and AK are syntax no definition may
  //   take, so such a part can never draw, and it fails its character too;
  // - a glyph or shape that reads as no character at all, a lone marker or one
  //   whose unreadable value swallows the rest included. A bare alias may read
  //   as a lone marker: between characters it spaces them like the marker it
  //   names.
  //
  // Decoration is left to the use site, which reports it, drops it and still
  // draws: a bracket's keys and values (`[margin=2]`, `[x=.]`) and a marker's
  // value (`B291/RK:x/B313` draws both characters at the default gap). An
  // unknown code is a forward reference, which define() allows by design. A part
  // the reader cannot take for a code at all (`B291;!`) is left to the use site
  // too, which reports it as UNKNOWN_CODE: some of those fail only because a
  // definition is read without the spaces and quoted brackets top-level input
  // allows, and those want reading, not refusing.
  static #assertCodeStringReadable(callName, code, kind, entry) {
    const reading = BlissSVGBuilder.#readAsUsed(entry);
    if (!reading) return;
    const written = `${callName}("${code}"): the codeString "${entry.codeString}"`;
    const whereUsed = `where "${code}" is used instead, e.g. RK:2/${code}.`;
    const unreadablePart = BlissSVGBuilder.#findInReading(reading, (node) =>
      node.errorCode === WARNING_CODES.MALFORMED_COORDINATES);
    if (unreadablePart) {
      throw new Error(`${written} cannot be read (${WARNING_CODES.MALFORMED_COORDINATES}), so every use of "${code}" would warn and drop it. Write a position as :x,y with plain numbers, e.g. C8:1,2.`);
    }
    const marker = BlissSVGBuilder.#findInReading(reading, (node) => node.codeName === 'RK' || node.codeName === 'AK')?.codeName;
    if (marker) {
      throw new Error(`${written} uses a kerning marker (${marker}) as a part, which can never be drawn: a kerning marker sets the gap before a character. Write it ${whereUsed}`);
    }
    if ((kind === 'glyph' || kind === 'shape') && !reading.groups?.some((group) => group.glyphs?.length > 0)) {
      const markerAdvice = /\b(?:RK|AK)\b/.test(entry.codeString)
        ? `; a kerning marker alone is only a gap, so write it ${whereUsed}`
        : '.';
      throw new Error(`${written} reads as no character, so every use of "${code}" would draw nothing. A ${kind} must draw one character${markerAdvice}`);
    }
  }

  // The parser's reading of `entry`'s code string as written input that names
  // it, with the code string in the registry under the stand-in for exactly as
  // long as the read takes. The stand-in is a bare alias of the code string
  // alone, which every use expands as written, so what is judged is the code
  // string whatever kind of definition holds it and however a use of that kind
  // is stored. Null when the read throws, which only a runaway reference chain
  // can make it do, and that is not what #assertCodeStringReadable judges.
  static #readAsUsed(entry) {
    const standIn = BlissSVGBuilder.#READING_STAND_IN;
    const hadStandIn = Object.hasOwn(blissElementDefinitions, standIn);
    const displaced = blissElementDefinitions[standIn];
    blissElementDefinitions[standIn] = { codeString: entry.codeString };
    try {
      return BlissParser.parse(standIn);
    } catch {
      return null;
    } finally {
      if (hadStandIn) blissElementDefinitions[standIn] = displaced;
      else delete blissElementDefinitions[standIn];
    }
  }

  // The first node of a parsed reading, at any depth, that `matches`.
  static #findInReading(node, matches) {
    if (matches(node)) return node;
    for (const child of [...(node.groups ?? []), ...(node.glyphs ?? []), ...(node.parts ?? [])]) {
      const found = BlissSVGBuilder.#findInReading(child, matches);
      if (found) return found;
    }
    return undefined;
  }

  static #defineBare(code, definition, codeString, options = {}, warnings) {
    BlissSVGBuilder.#validateCode(code);

    if (typeof codeString !== 'string' || codeString.trim().length === 0) {
      throw new Error(`define("${code}"): "codeString" must be a non-empty, non-whitespace string.`);
    }

    // `;;` is a word-level indicator applied at the USE SITE (WORD;;INDICATOR),
    // never baked into a stored definition -- the same rule #defineGlyph and
    // #defineShape enforce, extended to bare aliases. Baking it in is nonsensical:
    // a further use-site `;;` on such a definition would nest word-indicators, yet
    // a word carries only one. Reject ANY `;;`, whether or not the code after it
    // is itself an indicator. (Strict Indicator Separation.)
    if (judgedCodeString(codeString).includes(';;')) {
      throw new Error(`define("${code}"): a definition cannot contain a word-level indicator (";;"); apply a word indicator at the use site (WORD;;INDICATOR).`);
    }

    // Reject a definition cycle at define time. Bare aliases can reference any
    // type (glyph/shape/bare), so unlike #defineGlyph/#defineShape this path had
    // no cycle guard: a cycle (CA -> CB -> CA, or a direct self-reference) was
    // stored and then crashed at render with "Maximum recursion depth". Rejecting
    // one side here leaves the chain terminating at an unregistered code instead.
    if (BlissSVGBuilder.#hasCircularReference(code, codeString)) {
      throw new Error(`define("${code}"): circular reference detected`);
    }

    // Part-merge operand rule: a ; part must be a part (a primitive or a flagged
    // glyph/indicator), never a composition. Reject a codeString that uses a
    // composed unflagged alias as a ;-part (checked on the written codeString,
    // which is also what gets stored), so define() is consistent with the
    // use-site failure.
    if (BlissSVGBuilder.#hasCompositePartViolation(codeString)) {
      throw new Error(`define("${code}"): a ; part cannot be a composition ("${codeString}"). A ; part must be a primitive or a flagged glyph; attach indicators at the use site (BASE;INDICATOR) or compose words with /.`);
    }

    BlissSVGBuilder.#assertReplaceable(code, options);

    // Store-as-written: bare-alias references in the
    // codeString stay verbatim, so definition content is late-bound like a
    // native code (a redefine of a referenced code flows through to every
    // composition using it). Only /SP/ space segments normalize.
    const stored = BlissSVGBuilder.#normalizeSpaceSegments(codeString);

    // Word definitions (containing /) must not have internal position
    // modifiers, not even through a referenced alias: the guard judges the
    // RESOLVED VIEW so a stored 'POSX/B313' cannot bake coordinates via
    // POSX = 'B291:2,3'. Position belongs at the usage site, e.g. WORD:2,0.
    BlissSVGBuilder.#assertNoWordInternalCoordinates(
      'define', code, BlissSVGBuilder.#resolveBareAliases(stored), stored
    );

    const entry = { codeString: stored };

    if (definition.defaultOptions && typeof definition.defaultOptions === 'object') {
      // Snapshot ONCE, validate the snapshot, store the SAME snapshot: the
      // guard must judge exactly what the registry keeps, or an accessor /
      // Proxy could show one set of keys to validation and another to storage.
      const defaultOptionsSnapshot = { ...definition.defaultOptions };
      if (Object.keys(defaultOptionsSnapshot).length > 0) {
        BlissSVGBuilder.#assertDefaultOptionsDescribeTheCharacter('define', code, defaultOptionsSnapshot);
        entry.defaultOptions = BlissSVGBuilder.#toCuratedSpelling(defaultOptionsSnapshot, code, warnings);
      }
    }

    BlissSVGBuilder.#assertOwnBracketDescribesTheCharacter('define', code, entry.codeString);

    if (resolveEffectiveDefinition(entry, blissElementDefinitions)?.isIndicator === true) {
      BlissSVGBuilder.#assertNoIndicatorBakeDependents('define', code, entry);
    }

    BlissSVGBuilder.#assertCodeStringReadable('define', code, 'bare', entry);

    blissElementDefinitions[code] = entry;
  }

  /**
   * Define one or more codes. The single public entry point for all definitions.
   *
   * Use the optional `type` field to specify the definition type:
   * - `type: 'glyph'` — Bliss character (sets isBlissGlyph, glyphCode)
   * - `type: 'shape'` — shape (primitive with getPath, or composite with codeString)
   * - `type: 'externalGlyph'` — external glyph (getPath + glyph)
   * - No type — bare definition (word, alias, or any codeString-based code)
   *
   * When no `type` is specified, auto-detection applies for getPath-based definitions:
   * - Has getPath + glyph → externalGlyph
   * - Has getPath (no glyph) → shape
   * - Has codeString (no type) → bare definition
   *
   * @param {Object.<string, Object>} definitions - Map of code → definition
   * @param {Object} [options]
   * @param {boolean} [options.overwrite=false]
   * @returns {{ defined: string[], skipped: string[], errors: string[] }}
   */
  static define(definitions, options = {}) {
    const result = { defined: [], skipped: [], errors: [], warnings: [] };

    if (!definitions || typeof definitions !== 'object') {
      return result;
    }

    for (const [code, definition] of Object.entries(definitions)) {
      try {
        // A code string is read as an input string is: the whitespace outside
        // its brackets is dropped before it is judged and stored. Kept, it
        // reached every code lookup, so each use failed as an unknown code.
        // Read once, here, and handed on beside the definition, which is read
        // as given: a copy ran the caller's accessors on an object their class
        // never made, so one reading a private field threw.
        const written = definition?.codeString;
        const codeString = typeof written === 'string' ? BlissSVGBuilder.#readCodeString(written) : written;
        const type = definition?.type;

        if (type && type !== 'glyph' && type !== 'shape' && type !== 'externalGlyph') {
          result.errors.push(`"${code}": unknown type "${type}". Use 'glyph', 'shape', or 'externalGlyph'.`);
          continue;
        }

        // isIndicator declares a compound indicator glyph and is honored only
        // on a type:'glyph' definition. On a bare alias, shape, or external
        // glyph the flag was silently dropped, so the `;`-slot render and the
        // `;;` gate disagreed with the stated intent.
        // Reject it and point to the documented form. Indicator-ness still
        // rides through an unflagged bare alias whose target is a real
        // indicator (e.g. { codeString: 'B81' }); only the flag on a non-glyph
        // definition is rejected.
        if (definition?.isIndicator === true && type !== 'glyph') {
          result.errors.push(`"${code}": isIndicator is only valid on a type:'glyph' definition (a compound indicator glyph). To declare a custom indicator, use type:'glyph' with isIndicator:true.`);
          continue;
        }

        if (type === 'glyph') {
          BlissSVGBuilder.#defineGlyph(code, definition, codeString, options, result.warnings);
        } else if (type === 'shape') {
          BlissSVGBuilder.#defineShape(code, definition, codeString, options, result.warnings);
        } else if (type === 'externalGlyph') {
          BlissSVGBuilder.#defineExternalGlyph(code, definition, options, result.warnings);
        } else if (typeof definition?.getPath === 'function' && typeof definition?.char === 'string') {
          BlissSVGBuilder.#defineExternalGlyph(code, definition, options, result.warnings);
        } else if (typeof definition?.getPath === 'function') {
          BlissSVGBuilder.#defineShape(code, definition, codeString, options, result.warnings);
        } else if (typeof codeString === 'string') {
          BlissSVGBuilder.#defineBare(code, definition, codeString, options, result.warnings);
        } else {
          result.errors.push(`"${code}": unable to detect definition type. Provide codeString, type+getPath+width+height (shape), or type+getPath+char (externalGlyph).`);
          continue;
        }
        result.defined.push(code);
      } catch (err) {
        if (err.code === 'ALREADY_EXISTS') {
          result.skipped.push(code);
        } else {
          result.errors.push(`"${code}": ${err.message}`);
        }
      }
    }

    return result;
  }

  // Registry membership is OWN-property membership: the definitions object
  // inherits from Object.prototype, so a plain `in` or truthy lookup reports
  // inherited names (toString, constructor, __proto__, ...) as defined codes
  // and hands back JS built-ins as definitions. define()'s existence gate
  // (#assertReplaceable) intentionally keeps its truthy check: it classifies
  // inherited names as already-exists in the DEFAULT path. That accident does
  // NOT hold under overwrite:true, where a non-literal "__proto__" key (e.g.
  // JSON.parse output) still reaches the registry assignment and reassigns
  // the registry's prototype through the inherited setter; closing that
  // vector belongs to a define-side name policy, not to this check.
  // The text part's entry is the library's own, not a definition a caller can
  // ask about.
  static #ownsDefinition(code) {
    return code !== TEXT_PART_CODE && Object.prototype.hasOwnProperty.call(blissElementDefinitions, code);
  }

  /**
   * Check if a code is defined.
   * @param {string} code
   * @returns {boolean}
   */
  static isDefined(code) {
    return BlissSVGBuilder.#ownsDefinition(code);
  }

  /**
   * Get definition metadata for a code (frozen copy, not the live object).
   *
   * @param {string} code
   * @returns {Object|null} Frozen metadata object, or null if not found
   */
  static getDefinition(code) {
    if (!BlissSVGBuilder.#ownsDefinition(code)) return null;
    const def = blissElementDefinitions[code];

    const copy = {};
    for (const [key, value] of Object.entries(def)) {
      if (typeof value === 'object' && value !== null) {
        copy[key] = Object.freeze({ ...value });
      } else {
        copy[key] = value;
      }
    }

    copy.type = BlissSVGBuilder.#detectType(def);

    copy.isBuiltIn = protectedCodes.has(code);

    return Object.freeze(copy);
  }

  /**
   * List all defined codes, optionally filtered by type.
   *
   * @param {Object} [filter]
   * @param {'shape'|'glyph'|'externalGlyph'|'bare'|'space'} [filter.type]
   * @returns {string[]}
   */
  static listDefinitions(filter = {}) {
    const codes = Object.keys(blissElementDefinitions);

    if (!filter.type) return codes;

    return codes.filter(code => {
      return BlissSVGBuilder.#detectType(blissElementDefinitions[code]) === filter.type;
    });
  }

  /**
   * Remove a custom definition. Built-in definitions cannot be removed.
   *
   * @param {string} code
   * @returns {boolean} true if removed
   * @throws {Error} If attempting to remove a built-in definition
   */
  static removeDefinition(code) {
    if (protectedCodes.has(code)) {
      throw new Error(`removeDefinition("${code}"): cannot remove built-in definitions.`);
    }
    if (!BlissSVGBuilder.#ownsDefinition(code)) {
      return false;
    }
    delete blissElementDefinitions[code];
    return true;
  }

  // The function an app handed over to draw text with, or null. One at a
  // time, for every builder, like the definitions.
  static #textDrawer = null;

  /**
   * Hand the builder a function that draws text: one that turns a run of text
   * and a size into a path. One function at a time, for every builder; `null`
   * takes it away again.
   *
   * It is asked for the text the built-in letters cannot draw, in an inline
   * text and in a caption, by every picture built or changed from then on. A
   * picture built before keeps what it was drawn with.
   *
   * @param {((text: string, size: number) => ({ path: string, advance: number } | null)) | null} drawer
   * @throws {TypeError} If `drawer` is neither a function nor `null`
   */
  static setTextDrawer(drawer) {
    if (drawer !== null && typeof drawer !== 'function') {
      const given = Array.isArray(drawer) ? 'an array'
        : drawer === undefined ? 'undefined'
        : `${typeof drawer === 'object' ? 'an' : 'a'} ${typeof drawer}`;
      throw new TypeError(`setTextDrawer(): the text drawer is a function, or null to take it away, and ${given} is neither.`);
    }
    BlissSVGBuilder.#textDrawer = drawer;
  }

  /**
   * Patch one or more properties on an existing custom definition.
   * Only allowed keys for the definition's type are accepted.
   * Built-in definitions cannot be patched.
   *
   * @param {string} code - The code to patch
   * @param {Object} changes - Properties to update
   * @returns {{ patched: true }}
   * @throws {Error} If code is not defined, is built-in, or changes are invalid
   */
  static patchDefinition(code, changes) {
    // Same channel as define()'s, for the same reason: a patched
    // defaultOptions bag can collapse two spellings of one name, and the
    // displaced value must not vanish in silence here either.
    const warnings = [];
    if (!BlissSVGBuilder.#ownsDefinition(code)) {
      throw new Error(`patchDefinition("${code}"): code is not defined.`);
    }
    if (protectedCodes.has(code)) {
      throw new Error(`patchDefinition("${code}"): cannot patch built-in definitions.`);
    }
    if (!changes || typeof changes !== 'object') {
      throw new Error(`patchDefinition("${code}"): changes must be an object.`);
    }
    // Read as define() reads one (see there): once, here, with `changes`
    // itself read as given. Every later use of the patch's code string reads
    // this one, and so does the definition it is stored on.
    let newCodeString = typeof changes.codeString === 'string'
      ? BlissSVGBuilder.#readCodeString(changes.codeString) : changes.codeString;

    const def = blissElementDefinitions[code];

    const type = BlissSVGBuilder.#detectType(def);

    // Reject type changes and internal flags
    const internalKeys = new Set(['type', 'isShape', 'isExternalGlyph', 'isBlissGlyph', 'glyphCode', 'isBuiltIn']);
    for (const key of Object.keys(changes)) {
      if (internalKeys.has(key)) {
        throw new Error(`patchDefinition("${code}"): cannot change "${key}" via patch.`);
      }
    }

    // Allowed keys per type
    const allowedByType = {
      glyph: ['codeString', 'anchorOffsetX', 'anchorOffsetY', 'width', 'isIndicator', 'shrinksPrecedingWordSpace', 'kerningRules', 'defaultOptions'],
      shape: ['getPath', 'codeString', 'width', 'height', 'x', 'y', 'extraPathOptions', 'defaultOptions'],
      externalGlyph: ['getPath', 'width', 'char', 'y', 'height', 'kerningRules', 'defaultOptions'],
      bare: ['codeString', 'defaultOptions'],
      space: ['defaultOptions']
    };

    const allowed = new Set(allowedByType[type] || []);
    for (const key of Object.keys(changes)) {
      if (!allowed.has(key)) {
        throw new Error(`patchDefinition("${code}"): "${key}" is not a valid property for type "${type}".`);
      }
    }

    // Validate getPath is a function if provided
    if ('getPath' in changes && typeof changes.getPath !== 'function') {
      throw new Error(`patchDefinition("${code}"): "getPath" must be a function.`);
    }

    // If codeString is being patched, validate references and circular refs
    if ('codeString' in changes) {
      if (typeof newCodeString !== 'string' || newCodeString.trim().length === 0) {
        throw new Error(`patchDefinition("${code}"): "codeString" must be a non-empty, non-whitespace string.`);
      }
      // A `;;` word-level indicator is a use-site construct (WORD;;INDICATOR);
      // NO definition of any type may bake one in, so this guard is universal.
      // A `/` word separator is glyph/shape-only (a bare alias may itself be a
      // word). Mirror the #defineGlyph/#defineShape/#defineBare guards so
      // patchDefinition cannot construct a state define() forbids. (Strict
      // Indicator Separation.)
      const judged = judgedCodeString(newCodeString);
      if (judged.includes(';;')) {
        throw new Error(`patchDefinition("${code}"): a definition cannot contain a word-level indicator (";;"); apply a word indicator at the use site (WORD;;INDICATOR).`);
      }
      const allowedRefTypes = type === 'glyph' ? ['glyph', 'shape', 'externalGlyph']
        : type === 'shape' ? ['shape']
        : ['glyph', 'shape', 'bare', 'externalGlyph'];
      // A shape's references are judged before it is judged as a word, as
      // define() judges one: a shape draws no letter, so a text in it is
      // refused for its letters however many it holds.
      const refError = BlissSVGBuilder.#validateReferences(code, newCodeString, allowedRefTypes);
      if (type === 'shape' && refError) throw new Error(`patchDefinition(${refError})`);
      if ((type === 'glyph' || type === 'shape') && (judged.includes('/') || BlissSVGBuilder.#wordTextOf(newCodeString))) {
        throw new Error(`patchDefinition("${code}"): a ${type} definition cannot be a multi-character word (${BlissSVGBuilder.#wordReasonOf(newCodeString)}). Define a word as a bare alias (omit type:"${type}").`);
      }
      if (refError) throw new Error(`patchDefinition(${refError})`);
      if (BlissSVGBuilder.#hasCircularReference(code, newCodeString)) {
        throw new Error(`patchDefinition("${code}"): circular reference detected`);
      }
      // Part-merge operand rule, mirroring #defineBare so both definition
      // surfaces agree: a bare codeString cannot use a composed unflagged alias
      // as a ;-part (checked on the written codeString, the form that gets stored).
      if (type === 'bare' && BlissSVGBuilder.#hasCompositePartViolation(newCodeString)) {
        throw new Error(`patchDefinition("${code}"): a ; part cannot be a composition ("${newCodeString}"). A ; part must be a primitive or a flagged glyph; attach indicators at the use site (BASE;INDICATOR) or compose words with /.`);
      }
    }

    // A shape is drawn by its getPath function or by its codeString, never by
    // both: define() keeps one, and a shape holding both drew one while every
    // save wrote the other. A patch that names either one means it, so the
    // patch is refused rather than trimmed.
    if (type === 'shape'
        && ('getPath' in changes || typeof def.getPath === 'function')
        && ('codeString' in changes || typeof def.codeString === 'string')) {
      throw new Error(`patchDefinition("${code}"): a shape is drawn either by its getPath function or by its codeString, and this patch would leave it with both. To change how "${code}" is drawn, remove it and define it again.`);
    }

    // On the patch surface, a glyph (not flagged isIndicator) cannot
    // bake an indicator, whichever property the patch changes — a codeString
    // gaining indicator anatomy, or an isIndicator un-flag on a compound
    // indicator that keeps its anatomy. The POST-patch state is judged, so
    // codeString + isIndicator:true in one patch stays legal.
    if (type === 'glyph' && ('codeString' in changes || 'isIndicator' in changes)) {
      const nextCodeString = 'codeString' in changes ? newCodeString : def.codeString;
      const nextIsIndicator = 'isIndicator' in changes ? changes.isIndicator === true : def.isIndicator === true;
      if (!nextIsIndicator && typeof nextCodeString === 'string') {
        const refs = BlissSVGBuilder.#extractReferencedCodes(nextCodeString);
        if (refs.some(ref => blissElementDefinitions[ref]?.isIndicator === true)) {
          throw new Error(`patchDefinition("${code}"): a glyph definition cannot bake in an indicator. Define a base+indicator combination as a bare alias (omit type:"glyph"), attach the indicator at the use site (BASE;INDICATOR), or flag a compound indicator with isIndicator:true.`);
        }
      }
    }

    // For bare definitions, store the codeString as written (bare-alias
    // references stay verbatim and resolve at parse time); SP segments
    // normalize to word breaks and the word-internal-coordinate guard
    // judges the resolved view, mirroring #defineBare (patch cannot
    // construct a state define() forbids).
    if ('codeString' in changes && type === 'bare') {
      newCodeString = BlissSVGBuilder.#normalizeSpaceSegments(newCodeString);
      BlissSVGBuilder.#assertNoWordInternalCoordinates(
        'patchDefinition', code, BlissSVGBuilder.#resolveBareAliases(newCodeString), newCodeString
      );
      changes = { ...changes, codeString: newCodeString };
    }

    // Deferred validation at the completing patch: a patch that
    // makes this definition an indicator — a glyph isIndicator flip, or a
    // bare codeString now resolving to an indicator — re-checks every custom
    // glyph referencing it, exactly like the completing define.
    const becomesIndicator =
      (type === 'glyph' && changes.isIndicator === true && def.isIndicator !== true) ||
      (type === 'bare' && 'codeString' in changes &&
        resolveEffectiveDefinition({ codeString: changes.codeString }, blissElementDefinitions)?.isIndicator === true);
    if (becomesIndicator) {
      BlissSVGBuilder.#assertNoIndicatorBakeDependents('patchDefinition', code, { ...def, ...changes });
    }

    // Validate BEFORE the apply loop, like every other patch guard: a
    // rejected patch must leave the definition fully unchanged, not partially
    // mutated depending on property order. The snapshot
    // taken here REPLACES the caller's object in `changes`, so the apply loop
    // stores exactly what was validated — an accessor / Proxy cannot show
    // different keys to the two reads.
    if (changes.defaultOptions && typeof changes.defaultOptions === 'object') {
      const defaultOptionsSnapshot = { ...changes.defaultOptions };
      if (Object.keys(defaultOptionsSnapshot).length > 0) {
        BlissSVGBuilder.#assertDefaultOptionsDescribeTheCharacter('patchDefinition', code, defaultOptionsSnapshot);
      }
      changes = { ...changes, defaultOptions: BlissSVGBuilder.#toCuratedSpelling(defaultOptionsSnapshot, code, warnings) };
    }

    if ('codeString' in changes) {
      BlissSVGBuilder.#assertOwnBracketDescribesTheCharacter('patchDefinition', code, newCodeString);
      BlissSVGBuilder.#assertCodeStringReadable('patchDefinition', code, type, { ...def, ...changes, codeString: newCodeString });
    }

    // Apply changes
    for (const [key, value] of Object.entries(changes)) {
      if (key === 'defaultOptions') {
        if (value && typeof value === 'object' && Object.keys(value).length > 0) {
          def.defaultOptions = { ...value };
        } else {
          delete def.defaultOptions;
        }
      } else if (key === 'kerningRules') {
        if (value && typeof value === 'object') {
          def.kerningRules = { ...value };
        } else {
          delete def.kerningRules;
        }
      } else if (key === 'codeString') {
        def.codeString = newCodeString;
      } else {
        def[key] = value;
      }
    }

    return { patched: true, warnings };
  }

  /**
   * Every number the picture is made of: the content box, the margins and crops
   * applied to it, and the two root dimensions derived from the result.
   *
   * It sits outside the `#svgCode` getter so `#rebuild` can judge the same
   * numbers the markup will carry without rendering anything. Pure arithmetic
   * over `#processedOptions` and the composition's own bounds, so calling it a
   * second time per render costs nothing and changes nothing.
   *
   * Returns exactly what its callers read. `color` and `strokeWidth` stayed
   * behind in the getter: they are paint, not geometry, and no size depends on
   * them.
   */
  #computeGeometry() {
    // Computed rendering dimensions
    const width = Math.max(this.composition.width, this.#processedOptions.minWidth ?? 0);
    const height = BAND_HEIGHT;

    // User-provided options with defaults
    const marginTop = this.#processedOptions.marginTop ?? 0.75;
    const marginBottom = this.#processedOptions.marginBottom ?? 0.75;
    const marginLeft = this.#processedOptions.marginLeft ?? 0.75;
    const marginRight = this.#processedOptions.marginRight ?? 0.75;

    // Compute crop values - can be numeric or 'auto' (computed from effectiveBounds)
    const bounds = this.composition.effectiveBounds;
    const rawCropLeft = this.#processedOptions.cropLeft ?? 0;
    const rawCropRight = this.#processedOptions.cropRight ?? 0;

    // Compact mode: crop up to 4 units total, preferring top then bottom,
    // limited by actual empty space (never crop into ink).
    // Explicit crop-top/crop-bottom override (not add to) the compact defaults.
    let rawCropTop, rawCropBottom;
    if (this.#processedOptions.cropCompact) {
      const topRoom = bounds.minY;
      const bottomRoom = height - bounds.maxY;
      const compactTop = Math.min(4, topRoom);
      const compactBottom = Math.min(4 - compactTop, bottomRoom);
      rawCropTop = this.#processedOptions.cropTop ?? compactTop;
      rawCropBottom = this.#processedOptions.cropBottom ?? compactBottom;
    } else if (this.#processedOptions.autoVertical) {
      rawCropTop = this.#processedOptions.cropTop ?? 'auto';
      rawCropBottom = this.#processedOptions.cropBottom ?? 'auto';
    } else {
      rawCropTop = this.#processedOptions.cropTop ?? 0;
      rawCropBottom = this.#processedOptions.cropBottom ?? 0;
    }

    const cropTop = rawCropTop === 'auto' ? bounds.minY : rawCropTop;
    const cropBottom = rawCropBottom === 'auto' ? (height - bounds.maxY) : rawCropBottom;

    // The captions stand on rows outside the band the crop kept, which the
    // symbols alone decide: a caption moves no crop at the top or the bottom.
    // The box grows by what the rows reach beyond that band. At the sides an
    // automatic crop keeps every caption whole, and one given as a number cuts
    // where it says.
    const captions = this.#placedCaptions({ top: cropTop, bottom: height - cropBottom });
    const rowsAbove = Math.max(0, cropTop - (captions?.top ?? Infinity));
    const rowsBelow = Math.max(0, (captions?.bottom ?? -Infinity) - (height - cropBottom));
    let cropLeft = rawCropLeft === 'auto' ? Math.min(bounds.minX, captions?.left ?? Infinity) : rawCropLeft;
    let cropRight = rawCropRight === 'auto' ? (width - Math.max(bounds.maxX, captions?.right ?? -Infinity)) : rawCropRight;

    // Ensure min-width is respected after auto horizontal cropping.
    // Numeric crops are deliberate, so only limit auto-computed crops.
    const minW = this.#processedOptions.minWidth ?? 0;
    if (minW > 0 && (rawCropLeft === 'auto' || rawCropRight === 'auto')) {
      const croppedWidth = width - cropLeft - cropRight;
      if (croppedWidth < minW) {
        const deficit = minW - croppedWidth;
        const autoLeft = rawCropLeft === 'auto' ? cropLeft : 0;
        const autoRight = rawCropRight === 'auto' ? cropRight : 0;
        const autoTotal = autoLeft + autoRight;
        if (autoTotal > 0) {
          const reduce = Math.min(deficit, autoTotal);
          if (rawCropLeft === 'auto') cropLeft -= reduce * (autoLeft / autoTotal);
          if (rawCropRight === 'auto') cropRight -= reduce * (autoRight / autoTotal);
        }
      }
    }

    let viewBoxX = -marginLeft + cropLeft;
    const viewBoxY = -marginTop + cropTop - rowsAbove;
    let gridOffsetX = 0;

    if (this.#processedOptions.center === true && width > this.composition.width) {
      const leftOverhang = -this.composition.x;
      const rightOverhang = (this.composition.x + this.composition.width) - this.composition.baseWidth;
      const maxOverhang = Math.max(leftOverhang, rightOverhang);
      const symmetricWidth = this.composition.baseWidth + 2 * maxOverhang;
      const extraSpace = width - symmetricWidth;
      const offset = extraSpace / 2;
      viewBoxX -= offset;
      gridOffsetX = viewBoxX + marginLeft;
    }
    // Clamp to >= 0: when crop insets past the available box (an empty
    // document, or a crop larger than the content), the raw difference goes
    // negative, which is invalid SVG. Flooring at 0 keeps the crop monotonic
    // (a wider crop shrinks the box toward 0 and stays there) and valid.
    const viewBoxWidth = Math.max(0, width + marginLeft + marginRight - cropLeft - cropRight);
    const viewBoxHeight = Math.max(0, height + marginTop + marginBottom - cropTop - cropBottom) + rowsAbove + rowsBelow;
    const svgAttributeMultiplier = 6;

    // Calculate SVG element dimensions (maintaining aspect ratio)
    let svgWidth, svgHeight;
    if (this.#processedOptions.svgHeight !== undefined) {
      // Height specified: calculate width to maintain aspect ratio.
      // Guard the clamped viewBoxHeight === 0 case so it never divides to NaN.
      svgHeight = this.#processedOptions.svgHeight;
      svgWidth = viewBoxHeight > 0 ? (viewBoxWidth / viewBoxHeight) * svgHeight : 0;
    } else {
      // Auto-calculate both dimensions
      svgWidth = svgAttributeMultiplier * viewBoxWidth;
      svgHeight = svgAttributeMultiplier * viewBoxHeight;
    }

    return {
      width, height, cropTop, cropBottom, cropLeft, cropRight, gridOffsetX,
      viewBoxX, viewBoxY, viewBoxWidth, viewBoxHeight, svgWidth, svgHeight, captions,
    };
  }

  // Every layer key that reaches one element, as [attribute, value, key],
  // farthest first: the global bracket's, then `levels`, the keys an element
  // background's word, character and part wrote (#takeBackgroundKeys),
  // outermost first; within each, every class the element carries, general to
  // specific. So the last entry for an attribute is the one in force: the
  // nearest key, and within one element the more specific class. That is the
  // order the classes are written in, which is what makes the precedence
  // readable in the markup rather than a rule to look up. Every target looked
  // up here comes from ELEMENT_CLASSES and never from input, so an inherited
  // name cannot reach it.
  #layerKeys(classes, levels = []) {
    return [this.#layerAttributes, ...levels].flatMap(keys => classes.flatMap((c) => {
      const target = targetOfClass(c);
      return Object.entries(keys[target] ?? {}).map(([attribute, value]) => [attribute, value, `${target}--${attribute}`]);
    }));
  }

  // The authored attributes for one element, each from the key in force.
  #authoredFor(classes, levels = []) {
    return Object.fromEntries(this.#layerKeys(classes, levels).map(([attribute, value]) => [attribute, value]));
  }

  // The finished picture: only the finished markup can be hashed, so the
  // filter ids are completed last.
  get #svgCode() {
    return fillFilterIds(this.#pictureMarkup(this.#contentRender()));
  }

  // The first half of a render: the geometry, the viewBox the root carries,
  // the picture's filter numbering, and the composition's markup as
  // svgContent gives it. The tree translates its filters while it renders,
  // reading the numbering from the shared options, which hold it for that
  // render alone; its filters are then numbered in the order they are
  // written, so the content's numbers come first and are the same however
  // the content is read. Its ids wait for the picture's hash.
  #contentRender() {
    const geometry = this.#computeGeometry();
    // The viewBox the root carries: the author's when it reads as one, else
    // the computed one. What covers the whole picture (the paper, the zones,
    // the global link's rect) is placed from it, so a written viewBox leaves
    // no strip of the picture uncovered.
    const viewBox = parseViewBox(this.#rootAttributes.viewBox)
      ?? { x: geometry.viewBoxX, y: geometry.viewBoxY, width: geometry.viewBoxWidth, height: geometry.viewBoxHeight };
    let count = 0;
    const filters = { viewBox, next: () => ++count };
    this.#sharedOptions.filters = filters;
    const rendered = this.composition.getSvgContent();
    this.#sharedOptions.filters = undefined;
    // Raw path data is wrapped in a <path> of its own.
    const content = numberFilters(rendered.startsWith('<') ? rendered : `<path d="${rendered}"/>`);
    return { geometry, viewBox, filters, content: content.markup, filterCount: content.count };
  }

  // The picture around a content render (#contentRender), its filter ids
  // still pending.
  #pictureMarkup({ geometry, viewBox, filters, content }) {
    const {
      width, height, cropTop, cropBottom, cropLeft, cropRight, gridOffsetX,
      viewBoxX, viewBoxY, viewBoxWidth, viewBoxHeight, svgWidth, svgHeight, captions,
    } = geometry;

    // User-provided options with defaults
    const color = this.#processedOptions.color ?? "#000000";
    const strokeWidth = this.#processedOptions.strokeWidth ?? DEFAULT_STROKE_WIDTH;

    const round = (num) => parseFloat(num.toFixed(4));

    // A CSS filter on one of the picture's layers is drawn as a native
    // <filter> (bliss-filters.js), numbered after the content's, in the order
    // the markup is written, and written on its own line: the first child of
    // the group it serves, or the line before the single shape. Its region
    // covers the viewBox and what the element draws (`site()`, as
    // translateFilters asks it, only where a filter translates). Every layer
    // passes through here except the root, whose filter stays page CSS.
    const layerMarkup = (attrs, site) => {
      const { entries, defs, shape } = translateFilters(Object.entries(attrs), site, filters);
      return { attributes: formatEntries(entries), filterLines: [...defs, shape].filter(Boolean).map(line => `    ${line}`) };
    };
    // How far a group's shapes draw past their own boxes: the largest reach
    // among their filters, which the group's own filter spreads further.
    const outsetOf = (shapes) => Math.max(0, ...shapes.map(({ attrs }) => filterReach(Object.entries(attrs))));

    const svgTitle = this.#processedOptions.svgTitle ?? "";
    const svgDesc = this.#processedOptions.svgDesc ?? "";
    const background = this.#processedOptions.background ?? "";
    const backgroundTop = this.#processedOptions.backgroundTop;
    const backgroundMid = this.#processedOptions.backgroundMid;
    const backgroundBottom = this.#processedOptions.backgroundBottom;
    const hasZones = backgroundTop || backgroundMid || backgroundBottom;

    let title = svgTitle ? `  <title>${svgTitle}</title>` : "";
    let desc = svgDesc ? `  <desc>${svgDesc}</desc>` : "";
    let gridPath = "";
    // The captions, after every symbol and outside every word's own group, so
    // nothing a word carries (its link, its attributes, its background)
    // reaches its caption. This layer sits outside the content group and
    // inherits none of its paint defaults, so it sets every paint name of the
    // root's entry in CONTAINER_SHADOWED_ATTRIBUTES itself: a paint written as
    // `root--fill` or `root--stroke` is reported as never showing, and must
    // not show here either. Each caption is one group that fills its letters;
    // the box of a letter with no shape is a line, as thin for the caption's
    // size as the box in an inline text is for its own.
    let svgText = "";
    if (captions) {
      const rows = captions.drawn.map(({ layout, size, color, centre, baseline }) => {
        const left = centre - (layout.inkLeft + layout.inkRight) / 2;
        const { letters, boxes } = textRunPaths(layout, left, baseline);
        const filled = letters === '' ? '' : `<path d="${letters}"/>`;
        const written = textRunDeviceText(layout, left, baseline, { fill: color });
        const lined = boxes === '' ? ''
          : `<path stroke="${color}" stroke-width="${round(strokeWidth * (size / TEXT_EM_SIZE))}" fill="none" d="${boxes}"/>`;
        return `    <g fill="${color}">${filled}${written}${lined}</g>`;
      });
      svgText = [
        `  <g class="bliss-captions" fill="none" stroke="none" stroke-linejoin="round" stroke-linecap="round" stroke-width="${strokeWidth}">`,
        ...rows,
        '  </g>',
      ].join('\n');
    }

    // The rects that paint the background, each with the box it covers: the
    // zones, or one paper over the whole viewBox.
    let backgroundRects = [];
    if (hasZones) {
      const bulkBg = background;
      const topColor = backgroundTop || bulkBg;
      const midColor = backgroundMid || bulkBg;
      const bottomColor = backgroundBottom || bulkBg;
      const zoneX = round(viewBox.x);
      const zoneWidth = round(viewBox.width);
      const topY = round(viewBox.y);
      // Zone heights floor at 0 like the outer viewBox dimensions: an ordinary
      // vertical crop can push the viewBox past the sky (y=8) or earth (y=16)
      // boundary, and a negative height is invalid SVG on <rect>.
      const topHeight = round(Math.max(0, 8 - viewBox.y));
      const bottomHeight = round(Math.max(0, viewBox.y + viewBox.height - 16));

      const zone = (classes, y, height, fill) => ({
        classes,
        computed: { x: zoneX, y, width: zoneWidth, height, stroke: 'none', fill },
        box: { minX: zoneX, minY: y, maxX: zoneX + zoneWidth, maxY: y + height },
      });

      backgroundRects = [
        topColor ? zone(ELEMENT_CLASSES.zoneTop, topY, topHeight, topColor) : null,
        midColor ? zone(ELEMENT_CLASSES.zoneMid, 8, 8, midColor) : null,
        bottomColor ? zone(ELEMENT_CLASSES.zoneBottom, 16, bottomHeight, bottomColor) : null,
      ].filter(Boolean);
    } else if (background !== "") {
      backgroundRects = [{
        classes: ELEMENT_CLASSES.backgroundZone,
        computed: { x: viewBox.x, y: viewBox.y, width: '100%', height: '100%', stroke: 'none', fill: background },
        box: { minX: viewBox.x, minY: viewBox.y, maxX: viewBox.x + viewBox.width, maxY: viewBox.y + viewBox.height },
      }];
    }

    // `background--` names the group, which is the background's single node; the
    // rects that paint are reached with `background-zone--`. The group is
    // written before its rects, so its filter is numbered first.
    let backgroundContent = '';
    if (backgroundRects.length > 0) {
      const rects = backgroundRects.map(({ classes, computed, box }) => ({ attrs: layerAttributes(classes, computed, this.#authoredFor(classes)), box }));
      const group = layerMarkup(layerAttributes(ELEMENT_CLASSES.background, {}, this.#authoredFor(ELEMENT_CLASSES.background)),
        () => ({ drawn: unionOf(rects.map(({ box }) => box)), outset: outsetOf(rects) }));
      backgroundContent = [
        `  <g ${group.attributes}>`,
        ...group.filterLines,
        ...rects.flatMap(({ attrs, box }) => {
          const rect = layerMarkup(attrs, () => ({ drawn: box }));
          return [...rect.filterLines, `    <rect ${rect.attributes}/>`];
        }),
        '  </g>',
      ].join('\n');
    }

    // Grid boundaries adjusted for cropping
    const gridStartX = gridOffsetX + cropLeft;
    const gridLineWidth = width - cropLeft - cropRight;
    const gridMinY = cropTop;
    const gridMaxY = height - cropBottom;

    // `grid-shift` moves every line by one amount on both axes, after the crop
    // window has chosen the lines where they sit unmoved. The coordinates move
    // rather than the group, so a `grid--transform` the author writes acts on
    // top instead of replacing a computed one. A moved coordinate is rounded
    // like the viewBox; at 0 every coordinate is written exactly as before.
    const gridShift = this.#processedOptions.gridShift ?? 0;
    const shifted = (position) => (gridShift === 0 ? position : round(position + gridShift));

    // A segment run `half` further at both ends, away from itself (a
    // zero-length one forward along its axis, as a square end is drawn). Each
    // lengthened coordinate takes the shift before it is rounded, once; at 0
    // the segment is written exactly as it runs.
    const away = (from, to, half) => (to < from ? -half : half);
    const hLine = (y, half) => {
      if (half === 0) return `M${shifted(gridStartX)},${shifted(y)}h${gridLineWidth}`;
      const reach = away(0, gridLineWidth, half);
      return `M${round(gridStartX + gridShift - reach)},${shifted(y)}h${round(gridLineWidth + 2 * reach)}`;
    };
    const vLine = (x, half) => {
      if (half === 0) return `M${shifted(x)},${shifted(gridMinY)}V${shifted(gridMaxY)}`;
      const reach = away(gridMinY, gridMaxY, half);
      return `M${shifted(x)},${round(gridMinY + gridShift - reach)}V${round(gridMaxY + gridShift + reach)}`;
    };
    const hLines = (ys, half) => ys.filter(y => y >= gridMinY && y <= gridMaxY).map(y => hLine(y, half)).join('');

    let getVerticalLines = (type, half) => {
      let pathData = "";
      let xs = [];

      switch(type) {
        case "minor":
          //odd numbers
          for (let x = 1; x <= width; x += 2) xs.push(x);
          break;
        case "medium":
          //even numbers not divisible with 4
          for (let x = 2; x <= width; x += 4) xs.push(x);
          break;
        case "major":
          //even numbers divisible with 4
          for (let x = 0; x <= width; x += 4) xs.push(x);
          break;
      }
      for (const x of xs.filter(x => x >= cropLeft && x <= width - cropRight)) {
        pathData += vLine(gridOffsetX + x, half);
      }
      return pathData;
    }
    if (this.#processedOptions.grid) {
      const gridMinorStrokeWidth = this.#processedOptions.gridMinorStrokeWidth ?? 0.166;
      const gridMinorColor = this.#processedOptions.gridMinorColor ?? "#ebebeb";
      const gridMediumStrokeWidth = this.#processedOptions.gridMediumStrokeWidth ?? 0.166;
      const gridMediumColor = this.#processedOptions.gridMediumColor ?? "#ebebeb";
      const gridMajorStrokeWidth = this.#processedOptions.gridMajorStrokeWidth ?? 0.166;
      const gridMajorColor = this.#processedOptions.gridMajorColor ?? "#c7c7c7";
      const gridSkyStrokeWidth = this.#processedOptions.gridSkyStrokeWidth ?? 0.166;
      const gridSkyColor = this.#processedOptions.gridSkyColor ?? "#858585";
      const gridEarthStrokeWidth = this.#processedOptions.gridEarthStrokeWidth ?? 0.166;
      const gridEarthColor = this.#processedOptions.gridEarthColor ?? "#858585";

      // Each family's path data, its segments run `half` further at both ends.
      const minorD = (half) => hLines([1,3,5,7,9,11,13,15,17,19], half) + getVerticalLines("minor", half);
      const mediumD = (half) => hLines([2,6,10,14,18], half) + getVerticalLines("medium", half);
      const majorD = (half) => hLines([0,4,12,20], half) + getVerticalLines("major", half);
      const skyD = (half) => hLines([8], half);
      const earthD = (half) => hLines([16], half);

      // A line is drawn with butt ends on segments run half its width further
      // at both ends: the area a square end covers, which Chrome draws
      // differently from this identical shape (a shade light at the default
      // size, and into a second pixel row where the grid falls between pixels).
      // The two agree only on the builder's own path and cap, at a width read
      // in user units, so a line whose cap, path or vector-effect the author
      // wrote, or whose width is no number, is written as before: its plain
      // extents, under square ends or the author's own cap, follow whatever
      // width the renderer resolves. The width is the one written on the
      // line, the author's where a key set it.
      //
      // The computed key order below is load-bearing: a reordered attribute is a
      // diff in every grid assertion in the suite. Every line runs within one
      // extent, from gridStartX across gridLineWidth and from gridMinY to
      // gridMaxY, moved by the shift, so its box, which its filter's region
      // covers, is that extent widened by half the width written on it: as far
      // as a square or round end reaches, under the builder's cap or the
      // author's. A non-scaling width (`vector-effect`) is in screen pixels, so
      // read as user units it covers more wherever a unit is drawn at least a
      // pixel wide. A width a renderer cannot read draws the one the line
      // inherits, the grid group's or the root's (inheritedWidth), and the box
      // takes the option's where that is wider, so a width only the renderer
      // reads (`5px`) sizes no box smaller than the option does.
      const gridAuthored = this.#authoredFor(ELEMENT_CLASSES.grid);
      const gridLine = (classes, strokeWidth, stroke, pathData) => {
        const authored = this.#authoredFor(classes);
        const written = writtenWidth(authored['stroke-width'] ?? strokeWidth);
        const lengthened = written !== undefined && !['stroke-linecap', 'd', 'vector-effect'].some(name => Object.hasOwn(authored, name));
        const width = written ?? Math.max(strokeWidth, inheritedWidth(gridAuthored, this.#rootAttributes));
        const d = pathData(lengthened ? width / 2 : 0);
        return d ? {
          classes,
          authored,
          computed: { 'stroke-width': strokeWidth, stroke, 'stroke-linecap': lengthened ? 'butt' : 'square', 'stroke-linejoin': 'miter', d },
          box: {
            minX: gridStartX + gridShift - width / 2,
            minY: gridMinY + gridShift - width / 2,
            maxX: gridStartX + gridShift + gridLineWidth + width / 2,
            maxY: gridMaxY + gridShift + width / 2,
          },
        } : null;
      };

      const lines = [
        gridLine(ELEMENT_CLASSES.gridMinor,  gridMinorStrokeWidth,  gridMinorColor,  minorD),
        gridLine(ELEMENT_CLASSES.gridMedium, gridMediumStrokeWidth, gridMediumColor, mediumD),
        gridLine(ELEMENT_CLASSES.gridMajor,  gridMajorStrokeWidth,  gridMajorColor,  majorD),
        gridLine(ELEMENT_CLASSES.gridSky,    gridSkyStrokeWidth,    gridSkyColor,    skyD),
        gridLine(ELEMENT_CLASSES.gridEarth,  gridEarthStrokeWidth,  gridEarthColor,  earthD),
      ].filter(Boolean);

      // The group is written before its lines, so its filter is numbered first.
      const shapes = lines.map(({ classes, authored, computed, box }) => ({ attrs: layerAttributes(classes, computed, authored), box }));
      const group = layerMarkup(layerAttributes(ELEMENT_CLASSES.grid, { 'shape-rendering': 'crispEdges' }, gridAuthored),
        () => ({ drawn: unionOf(shapes.map(({ box }) => box)), outset: outsetOf(shapes) }));
      const gridLines = shapes.flatMap(({ attrs, box }) => {
        const line = layerMarkup(attrs, () => ({ drawn: box }));
        return [...line.filterLines, `    <path ${line.attributes}/>`];
      }).join('\n');

      gridPath = [
        '  <style>',
        '    @supports (-webkit-hyphens: none) {',
        // the shared class every grid line carries, read from the declaration so
        // renaming it cannot leave this rule selecting nothing
        `      .${ELEMENT_CLASSES.gridMinor[0]} { shape-rendering: geometricPrecision; }`,
        '    }',
        '  </style>',
        `  <g ${group.attributes}>`,
        ...group.filterLines,
        gridLines,
        '  </g>',
      ].join('\n');
    }

    const generator = LIB_VERSION ? `bliss-svg-builder/${LIB_VERSION}` : 'bliss-svg-builder';

    // The root's attributes are a MERGE, not a fixed string, so a user value can
    // replace a computed one rather than appending a duplicate (two width
    // attributes is invalid XML). Computed values first, then anything the
    // author supplied; the two names the library owns never arrive, since the
    // walk refuses them.
    const rootAttrs = {
      xmlns: 'http://www.w3.org/2000/svg',
      'data-generator': generator,
      width: round(svgWidth),
      height: round(svgHeight),
      viewBox: `${round(viewBoxX)} ${round(viewBoxY)} ${round(viewBoxWidth)} ${round(viewBoxHeight)}`,
      class: ELEMENT_CLASSES.root.join(' '),
      ...this.#rootAttributes,
    };
    // The spread above let an authored `class` overwrite the structural name;
    // put it back in front, keeping the position the literal established.
    rootAttrs.class = mergeStructuralClass(ELEMENT_CLASSES.root.join(' '), this.#rootAttributes['class']);

    // The five paint defaults sit on the content group, where the author's
    // global styling lands, so a value written globally replaces its default
    // in place rather than being contradicted by a default on an element below
    // it. Nothing above the content group sets a paint, so a host page's
    // `svg { fill: currentColor }` styles the root alone and the content
    // group's own `fill="none"` keeps the outlines unfilled.
    const paintDefaults = {
      fill: 'none',
      stroke: color,
      ...CONTENT_LINE_DEFAULTS,
      'stroke-width': strokeWidth,
    };
    const contentAttrs = layerAttributes(ELEMENT_CLASSES.content, paintDefaults, this.#contentAttributes);
    // A bare global vector-effect, stamped where it takes effect (see the walk);
    // only a value stamps, matching the element-scope handling in BlissElement.
    const contentInner = this.#globalVectorEffect
      ? BlissElement.applyVectorEffectToPaths(content, this.#globalVectorEffect)
      : content;
    // Written last of the layers, so its filter is numbered after theirs. Its
    // region covers everything the composition draws, its lines and its
    // element backgrounds, and how far the filters inside it carry them, and
    // a thin composition gets the shape that keeps it drawn, as an element's
    // group does.
    const contentLayer = layerMarkup(contentAttrs, () => ({
      drawn: this.composition.drawnArea,
      geometry: this.composition.effectiveBounds,
      outset: this.composition.filterOutset,
    }));
    const contentGroup = [
      `  <g ${contentLayer.attributes}>`,
      ...contentLayer.filterLines,
      `    ${contentInner}`,
      '  </g>',
    ];

    // A global link wraps the content group from outside, so the whole symbol
    // is one link, and its first child is a transparent rect over the viewBox:
    // a link is hit only where something paints, and the rect paints every
    // point without showing (`transparent` is a paint, `none` is not). An href
    // that is missing or refused builds no link, and its attributes go with it.
    const anchor = this.#globalAnchorAttributes;
    const symbol = BlissElement.isSafeHref(anchor.href) ? [
      `  <a ${formatAttributes(anchor)} style="cursor: pointer;">`,
      `    <rect ${formatAttributes({ x: round(viewBox.x), y: round(viewBox.y), width: '100%',
        height: '100%', fill: 'transparent', stroke: 'none' })}/>`,
      ...contentGroup.map((line) => `  ${line}`),
      '  </a>',
    ] : contentGroup;

    const svgStr = [
      `<svg ${formatAttributes(rootAttrs)}>`,
      title,
      desc,
      backgroundContent,
      gridPath,
      ...symbol,
      svgText,
      '</svg>',
    ].filter(Boolean).join('\n');

    // A dot, a comma and a letter each close the path of lines they are
    // written into and open a new one, which is left empty where nothing
    // follows. With the empty paths gone, letters that follow each other are
    // neighbouring filled paths, and are joined.
    return joinFilledPaths(svgStr.replace(/<path d=""\/>/g, ''));
  }
}

export { BlissSVGBuilder };
