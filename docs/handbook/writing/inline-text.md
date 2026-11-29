# Inline Text

Write a name, a number or a few words as text among Bliss characters.

## Overview

Put a text between two `!` marks where a character starts. It is drawn as filled letter shapes and takes its place in the line like a character:

<Demo code="B513/!Karl!" title="person (B513) + the text Karl" />

A text can be a word of its own, and can hold spaces:

<Demo code="B313//!New York!//B291" title="A text as a word of its own" />

Whatever it holds, the text is one character: `!Karl!` is a single character whose content is four letters. The gaps around it are the usual ones, the character gap to a neighbour in its word and the word gap to the next word, measured from the text's ink.

## What a text can hold

Letters, digits, punctuation and spaces:

<Demo code="!12:30!" title="Digits and punctuation: !12:30!" />

<Demo code="B457/B1057//!Hej, Karl!" title="hello (B457/B1057) + a text with a comma and a space" />

The built-in letter shapes cover every character of plain ASCII (the letters, the digits, the punctuation and the space) and the letters of [Latin & Cyrillic](/handbook/writing/latin-cyrillic): å, ä and ö, a wide selection of European accented letters, and Russian Cyrillic. Typographic quotes such as ’, signs such as € and letters of other scripts are outside them; see [A letter with no built-in shape](#a-letter-with-no-built-in-shape).

A tab or a no-break space inside a text is drawn as a space. Spaces at the ends of a text are drawn too, with their width: `!Hi !` is two letters and a space.

### Where a text starts and ends

`!` opens a text only where a character may start: at the start of a word, or after `/` (after any `[options]` written there). After `;` or `^` it does not, so a text is never a part: in `B291;!Karl!` the `!Karl!` is reported with [`UNKNOWN_CODE`](/reference/warning-codes#unknown-code) and its whole character is left out, `B291` too.

A text ends at the first `!` that is followed, after any spaces, by `/`, `;`, `^`, `:`, `{` or the end of the input. Any other `!` belongs to the text, so no mark needs escaping:

<Demo code="!Wow!!" title="The text Wow! is written !Wow!!" />

`!!` is not a text, and `! !` is a text of one space.

## Inline text and X letters

<Demo code="XKarl//!Karl!" title="XKarl and !Karl!" />

An inline text is drawn with the same letter outlines as the [X letters](/handbook/writing/latin-cyrillic), at the same distances between the letters, so `!Karl!` looks like `XKarl`. (Their boxes differ by a hair, because the box of an inline text is exactly its ink.) What differs is how they are built:

| | X letters (`XKarl`) | Inline text (`!Karl!`) |
|---|---|---|
| Characters | one per letter | one for the whole text |
| Holds | letters only | letters, digits, punctuation, spaces |
| Space between its letters | `external-glyph-space` | fixed, as X letters stand by default |
| From a program | `glyph(i)` reaches each letter | `glyph(i)` reaches the whole text |

Use X letters where each letter is a character of its own: a colour on one letter, kerning between two, wider letter spacing. Use an inline text for a name, a time or a phrase that holds more than letters, and wherever the text should act as one character, with one indicator over it, one colour and one position.

`external-glyph-space` does not move the letters inside a text:

<Demo code="[external-glyph-space=3]||XKarl//!Karl!" title="external-glyph-space=3 spreads the X letters, not the text" />

Beside an X letter, a text stands the letter gap (`external-glyph-space`) from it, as two X letters do.

## A text is a character

A text takes what a character takes. A colour fills its letters, written on the text, its word or the picture:

<Demo code="B513/[color=red]!Karl!" title="A colour on the text" />

An indicator is centred over the whole text:

<Demo code="!Karl!;B81" title="An indicator over the text" />

A head marker makes the text the head of its word, so a word indicator goes over it:

<Demo code="B313/!Karl!^;;B81" title="The text as the head of its word" />

A position moves it, and kerning before it works as before any character:

<Demo code="B513/!Karl!:0,-4" title="A position: !Karl!:0,-4" />

<Demo code="B313/RK:-1/!Karl!" title="Kerning before the text" />

The letters are filled shapes, not lines, so `stroke-width` leaves them alone:

<Demo code="[stroke-width=1]||B513/!Karl!" title="stroke-width=1 thickens B513, not the letters" />

A caption goes on the word that holds the text, as on any word: `B513/!Karl!{hi}`. See [Captions](/handbook/writing/captions).

## Its box

The box of a text is its ink. Its width runs from the first ink to the last (a space written first or last counts with its width), so a neighbour stands the character gap from what is seen. Its top is 11, and its bottom is the earthline (16), or 17.18 for a text that holds any letter that descends (`g`, `Q`, a comma):

```js
const builder = new BlissSVGBuilder('B513/!Karl!');
const { minX, minY, maxY } = builder.glyph(1).bounds;
console.log(minX, minY, maxY); // 6 11 16

console.log(new BlissSVGBuilder('!gypsy!').glyph(0).bounds.maxY); // 17.18
```

`B513` ends at 4, so the text starts the character gap (2) after it.

## What a save writes

`toString()` writes a text as it was written. In `toJSON()` it is a part with the field `text`, and its element says so with `isText`; its `codeName` and `char` are empty:

```js
const builder = new BlissSVGBuilder('B513/!Karl!');
console.log(builder.toString()); // B513/!Karl!
console.log(JSON.stringify(builder.toJSON().groups[0].glyphs[1])); // {"parts":[{"text":"Karl"}]}
console.log(builder.glyph(1).isText); // true
```

The same field builds a text from object input:

```js
const builder = new BlissSVGBuilder({ groups: [{ glyphs: [{ parts: [{ text: 'Karl' }] }] }] });
console.log(builder.toString()); // !Karl!
```

## A text with no spelling

A text that holds a `!` followed by `/`, `;`, `^`, `:` or `{`, or an empty text, cannot be written between `!` marks: the first such `!` would end it. In the DSL it simply ends there (`!Hi!/Go!` is the text `Hi`, then the unknown code `Go!`). A program that hands one over in object input gets [`MALFORMED_ELEMENT`](/reference/warning-codes#malformed-element), and the character is left out:

```js
const builder = new BlissSVGBuilder({ groups: [{ glyphs: [{ parts: [{ text: 'Hi!/Go' }] }] }] });
console.log(builder.warnings.map((warning) => warning.code)); // [ 'MALFORMED_ELEMENT' ]
console.log(JSON.stringify(builder.toString())); // ""
```

A caption never has this problem: it can be written as the option `caption` instead.

## Line breaks and unclosed texts

A line break inside a text is kept as written and drawn as a space, and the build reports [`UNSUPPORTED_LINE_BREAK`](/reference/warning-codes#unsupported-line-break): a text is drawn on one line. A line break is any of these seven characters: line feed, vertical tab, form feed, carriage return, next line (U+0085), line separator (U+2028) and paragraph separator (U+2029).

```js
const builder = new BlissSVGBuilder('!Karl\nLund!');
console.log(builder.warnings.map((warning) => warning.code)); // [ 'UNSUPPORTED_LINE_BREAK' ]
console.log(JSON.stringify(builder.toString())); // "!Karl\nLund!"
```

A `!` with no closing `!` does not open a text. What it starts is an unknown code, reported with [`UNKNOWN_CODE`](/reference/warning-codes#unknown-code), and its character is left out:

<Demo code="!Karl//B464" title="An unclosed text: UNKNOWN_CODE, and B464 is drawn" />

## In a definition

A definition's code string is read by the same rules, so a bare alias (a definition with no `type`) can hold a text. The name then gives the text wherever it stands for a character or a word, and takes options and a position like any name:

```js
BlissSVGBuilder.define({ KARL: { codeString: '!Karl!' } });

const builder = new BlissSVGBuilder('B513/[color=red]KARL');
console.log(builder.toString()); // B513/[color=red]!Karl!
console.log(builder.warnings.length); // 0
```

`define()` judges the codes of a code string, not what a text holds, so `{ codeString: 'B513/!12:30!' }` is accepted. A text is not read in a typed glyph or shape, or behind a name used as a `;` part: there `!Karl!` is an unknown code.

## A letter with no built-in shape

A text with a letter outside the built-in shapes (Greek, say) is drawn by your app's text drawer if it has one, and in a browser page by the device's own font. Where neither is there, each such letter is drawn as an empty box and the build reports `MISSING_LETTER_SHAPES`. The steps are in [How Text Is Drawn](/handbook/writing/text-drawing).
