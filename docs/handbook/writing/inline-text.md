# Inline Text

Write a name, a number or a few words as text among Bliss characters.

## Overview

Put a text between two `!` marks where a character starts. Its letters are drawn as filled shapes and stand in the line like characters:

<Demo code="B513/!Karl!" title="person (B513) + the text Karl" />

A text can be a word of its own, and can hold spaces:

<Demo code="B313//!New York!//B291" title="A text as a word of its own" />

A text is its letters: `!Karl!` is four characters, K, a, r and l, in the word it is written in. It is the same four characters however they are written, so `!K!/!a!/!r!/!l!` is the same word. A space inside a text is a letter of that word, as wide as the font makes it, so `!New York!` is one word of eight characters.

## What a text can hold

Letters, digits, punctuation and spaces:

<Demo code="!12:30!" title="Digits and punctuation: !12:30!" />

<Demo code="B457/B1057//!Hej, Karl!" title="hello (B457/B1057) + a text with a comma and a space" />

The built-in letter shapes cover every character of plain ASCII (the letters, the digits, the punctuation and the space) and the letters of [Latin & Cyrillic](/handbook/writing/latin-cyrillic): å, ä and ö, a wide selection of European accented letters, and Russian Cyrillic. Typographic quotes such as ’, signs such as € and letters of other scripts are outside them; see [A letter with no built-in shape](#a-letter-with-no-built-in-shape).

A tab or a no-break space inside a text is drawn as a space. Spaces at the ends of a text are letters too: `!Hi !` is three characters, the last one a space.

### Where a text starts and ends

`!` opens a text where a character may start: at the start of a word, or after `/` (after any `[options]` written there). After a single `;` it opens a text of one letter, as [a part of a character](#a-letter-as-a-part). After `^` or `;;` it opens none.

A text ends at the first `!` that is followed, after any spaces, by `/`, `;`, `^`, `:`, `{` or the end of the input. Any other `!` belongs to the text, so no mark needs escaping:

<Demo code="!Wow!!" title="The text Wow! is written !Wow!!" />

`!!` is not a text, and `! !` is a text of one space.

## Letters are characters

Each letter takes what a character takes. What is read as one letter is one character, also where it is stored as several code points (a letter with a combining accent, an emoji joined from several). An option written before a text is on every letter of it (an `x` and an `id`, which place or name one thing, stay on its first letter), and a colour fills the letters, written on the text, its word or the picture:

<Demo code="B513/[color=red]!Karl!" title="A colour on the text" />

To style one letter, write it as a text of its own. The letters around it are still the same word:

<Demo code="!K!/[color=red]!a!/!rl!" title="One red letter" />

A position after a text moves the whole text, and kerning before it works as before any character:

<Demo code="B513/!Karl!:0,-4" title="A position: !Karl!:0,-4" />

<Demo code="B313/RK:-1/!Karl!" title="Kerning before the text" />

Kerning between two letters is written between them:

<Demo code="!A!/RK:-1/!V!" title="A and V pulled together: !A!/RK:-1/!V!" />

A head marker after a text marks its last letter (`!Karl!^`). A word indicator is written after the word with `;;`, as for any word (`!Karl!;;B81`). A character indicator, written with a single `;`, goes on one letter (`!a!;B81`); after a text of several letters it is refused, see [A letter as a part](#a-letter-as-a-part).

The letters are filled shapes, not lines, so `stroke-width` leaves them alone:

<Demo code="[stroke-width=1]||B513/!Karl!" title="stroke-width=1 thickens B513, not the letters" />

A caption goes on the word that holds the text, as on any word: `B513/!Karl!{hi}`. See [Captions](/handbook/writing/captions).

### From a program

A letter is reached, changed, replaced and removed like any character:

```js
const builder = new BlissSVGBuilder('!Karl!');
console.log(builder.glyph(1).char); // a

builder.glyph(1).replace('!e!');
console.log(builder.toString()); // !Kerl!

builder.group(0).addGlyph('!s!');
console.log(builder.toString()); // !Kerls!
```

## Spacing

Letters that follow each other in a word stand at the font's own spacing: every letter has the room its font gives it, and a pair the font kerns (`AV`) stands closer. The option `letter-space` makes every letter gap wider by the number you write, or narrower with a negative number, for the whole picture:

<Demo code="[letter-space=0.5]||B313/!Karl!/B291" title="letter-space=0.5: every letter gap 0.5 wider" />

Between a letter and a Bliss character stands the character gap (`char-space`), as between two Bliss characters. See [Spacing](/handbook/writing/spacing#letter-spacing).

## A letter as a part

A text of one letter can be a part of a character. It is written after `;` and takes a position there:

<Demo code="B313;!a!:3,0" title="A letter as a part of a character: B313;!a!:3,0" />

<Demo code="!a!;!b!:3,0" title="Two letters in one character: !a!;!b!:3,0" />

A text of several letters is a word, and a word cannot be a part of a character. So `B291;!Karl!` and `!Karl!;B81` are reported with [`WORD_AS_PART`](/reference/warning-codes#word-as-part), and their character is not drawn.

## Its box

Every letter has a box of its own. Its width is the room the font gives the letter, less a small fixed amount at each side (0.38, the same for every letter), so a letter stands as far from a symbol before it as from one after it. Its top is 11. Its bottom is the earthline (16), or lower for a letter that descends (17.18 for `g`, `p` and `y`):

```js
const builder = new BlissSVGBuilder('B513/!Karl!');
const { minX, minY, maxY } = builder.glyph(1).bounds;
console.log(minX, minY, maxY); // 6 11 16

console.log(new BlissSVGBuilder('!gypsy!').glyph(0).bounds.maxY); // 17.18
```

`B513` ends at 4, so the box of the K starts the character gap (2) after it.

## What a save writes

`toString()` writes letters that follow each other with the same options as one text, and a letter with something of its own apart from them. So `!K!/!a!/!r!/!l!` is saved as `!Karl!`, and a red a in it as `!K!/[color=red]!a!/!rl!`. A position on a text is saved on its letters (`!Karl!:2,3` as `!K!:2,3/!arl!:,3`), which reads back as the same picture.

In `toJSON()` every letter is a character whose part holds the letter in the field `text`. Its element says so with `isText` and gives the letter as `char`; it has no `codeName`:

```js
const builder = new BlissSVGBuilder('B513/!Karl!');
console.log(builder.toString()); // B513/!Karl!
console.log(JSON.stringify(builder.toJSON().groups[0].glyphs[1])); // {"parts":[{"text":"K"}]}
console.log(builder.glyph(1).isText, builder.glyph(1).char); // true K
```

The same field builds a text from object input. A text of several letters in one part is read as its letters:

```js
const builder = new BlissSVGBuilder({ groups: [{ glyphs: [{ parts: [{ text: 'Karl' }] }] }] });
console.log(builder.toString()); // !Karl!
console.log(builder.glyph(3).char); // l
```

## A text with no spelling

A text that holds a `!` followed, after any spaces, by `/`, `;`, `^`, `:` or `{`, or an empty text, cannot be written between `!` marks: the first such `!` would end it. In the DSL it simply ends there (`!Hi!/Go!` is the text `Hi`, then the unknown code `Go!`). A program that hands one over in object input gets [`MALFORMED_ELEMENT`](/reference/warning-codes#malformed-element), and the character is left out:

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

A definition's code string is read by the same rules, so a definition can hold a text. A bare alias (a definition with no `type`) of a text of several letters is a name for a word, as any alias of several characters is:

```js
BlissSVGBuilder.define({ KARL: { codeString: '!Karl!' } });

const builder = new BlissSVGBuilder('B513/KARL');
console.log(builder.toString()); // B513/!Karl!
console.log(builder.warnings.length); // 0
```

Such a name takes what a word takes: word options (`[color=red]|KARL`) and a position (`KARL:2,0`). It cannot stand as a `;` part, since a word cannot.

A typed glyph can hold a text of one letter, in any of its parts: `{ type: 'glyph', codeString: '!a!;!b!:3,0' }` is one character built from two letters. A text of several letters is refused in a typed glyph, which is a single character, and a shape holds no letters at all.

`define()` judges the codes of a code string, not what a text holds, so `{ codeString: 'B513/!12:30!' }` is accepted.

## The older X spelling

Before there were inline texts, letters were written with an `X` before them. That spelling is still read, and means the same text: `XKarl` is `!Karl!`, the same four characters, and is saved as `!Karl!`. See [Latin & Cyrillic](/handbook/writing/latin-cyrillic#the-x-spelling).

## A letter with no built-in shape

A text with a letter outside the built-in shapes (Greek, say) is still one character for each letter. It is drawn by your app's text drawer if it has one, and in a browser page by the device's own font. Where neither is there, each such letter is drawn as an empty box and the build reports `MISSING_LETTER_SHAPES`. The steps are in [How Text Is Drawn](/handbook/writing/text-drawing).
