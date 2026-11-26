/**
 * The option brackets of a code string as the parser found them before the
 * region scanner existed: its one tokenizer pattern, copied as it stood, kept
 * here as the oracle the scanner is compared with. Never edited to follow the
 * scanner: a difference between the two is a scanner bug.
 *
 * The pattern's `{...}` arm is part of the copy but is not what is compared:
 * the scanner reads a caption block by another rule on purpose, so the
 * comparison is made only on strings holding neither `{` nor `!`.
 */

const QUOTED_SPAN = String.raw`"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'`;
const OPTION_BRACKET_CONTENT = String.raw`(?:(?=(?<atom>` + QUOTED_SPAN + String.raw`|[^\]]))\k<atom>)*`;
const BRACKET_TOKEN_PATTERN = new RegExp(String.raw`\{(.*)\}|\[(` + OPTION_BRACKET_CONTENT + String.raw`)\]`, 'g');

// Each bracket as [start, end, content], in input order.
export const optionBracketsOf = (codeString) =>
  [...codeString.matchAll(BRACKET_TOKEN_PATTERN)]
    .filter((match) => match[2] !== undefined)
    .map((match) => [match.index, match.index + match[0].length, match[2]]);

// Whether the comparison applies: where a text or a caption could open, the
// scanner and the old pattern differ by design.
export const isComparable = (codeString) => !/[{!]/.test(codeString);
