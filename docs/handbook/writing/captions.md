# Captions

Write a text under (or over) a word, such as a gloss, a name or a translation.

## Overview

Write the text in braces right after the word. The caption is drawn under the word, centred on it, and the words stay where they stand (unless the caption is wider than its word; see [A wide caption gets room](#a-wide-caption-gets-room)):

<Demo code="B464{name}" title="name (B464) with the caption name" />

Each word can have a caption of its own:

<Demo code="B513/B10{I}//B464{name}//B894;B81{to be}" title="I (B513/B10), name (B464), to be (B894;B81)" />

A caption is drawn with the same letter shapes as an [inline text](/handbook/writing/inline-text), as filled shapes, so it looks the same wherever the picture is shown.

## Writing a caption

### A block after its word

`{...}` at the end of a word is that word's caption. The word option `caption` is the same caption written another way, and draws the same picture:

<Demo code="[caption=name]|B464" title="The word option: [caption=name]|B464" />

A caption ends at the first `}` that is followed, after any spaces, by `/`, `{` or the end of the input. Any other `}` belongs to the caption, so no mark needs escaping:

<Demo code="B313{and/or}" title="A slash inside a caption: B313{and/or}" />

What a block cannot hold is a `}` followed by one of those marks, as in the text `a}/b`. Such a caption is written as the option, where it needs no `}` at all: `[caption="a}/b"]|B313`.

### One caption for several words

`caption-span` makes the caption of a word cover that word and the words after it. It counts words, not characters, and counts forward from the word the caption is written on:

<Demo code="[caption-span=3]|B513/B10{my name is}//B464//B894;B81" title="One caption over three words" />

The caption is centred on the words it covers. A count of 1 is the word alone, which is what a caption does when no count is written.

### A caption for the whole line

Written for the whole picture, `caption` is a caption for the whole line, centred under all of it:

<Demo code="[caption=Hej, jag heter Karl]||B457/B1057" title="A caption for the whole line" />

A text with a `;`, a `]` or a `|` in it goes in quotes, as any option value does:

<Demo code='[caption="Hello; goodbye"]||B457/B1057' title="A quoted caption" />

An apostrophe inside a text needs no quotes: `[caption=it's]|B313`. A quote mark opens a quote only as the first character of a value, so a text that starts with one goes in quotes of the other kind (`[caption="'tis"]|B313`). Written without them (`[caption='tis]|B313`) the caption is refused and reported ([`MALFORMED_QUOTED_VALUE`](/reference/warning-codes#malformed-quoted-value)): read as text, it would pair with a later text that ends with an apostrophe. A block needs no quotes at all: `B313{'tis}`.

Where a word has a caption of its own as well, the whole-line caption goes on the outer row:

<Demo code="[caption=Hej, jag heter Karl]||B457/B1057{hello}" title="A word caption and a whole-line caption" />

## Placing and styling a caption

Five options place a caption and set how it looks. Each works for the whole picture (`[...]||`), where it is the default for every caption of the line, and on a word (`[...]|`), where it is for the caption written on that word. The values each takes, and its default, are in [the numbers](#the-numbers) at the end of this page.

### Over the word: `caption-position`

<Demo code="[caption-position=top]||B313{hi}" title="caption-position=top" />

`bottom` puts the caption under the word, `top` over it. Without the option it is under.

### Further out or further in: `caption-offset`

A caption's row starts a fixed distance outside the symbols' band. `caption-offset` moves it from there, in grid units: away from the symbols for a positive number, toward them for a negative one, on either side.

<Demo code="[caption-offset=2]||B313{hi}" title="caption-offset=2" />

A negative offset can put the caption into an empty zone of the picture. `-4` is one zone in, and `B313` leaves the bottom zone empty, so the caption stands there and the picture does not grow:

<Demo code="[caption-offset=-4]||B313{hi}" title="caption-offset=-4: the caption one zone in" />

### When the symbol is in the way: `caption-fallback`

With a negative offset, a symbol may reach into the caption's row. `B604` reaches below the earthline. `push`, the default, moves the caption outward, clear of the symbol (where to is in [the numbers](#the-numbers)):

<Demo code="[caption-offset=-4]||B604{snow}" title="snow (B604): push moves the caption out of the way" />

`stay` leaves the caption where the offset put it, drawn over the lines:

<Demo code="[caption-offset=-4;caption-fallback=stay]||B604{snow}" title="caption-fallback=stay" />

`flip-push` and `flip-stay` first try the other side of the symbols, with the same offset. `B604` leaves the top zone empty, so the caption stands there:

<Demo code="[caption-offset=-4;caption-fallback=flip-stay]||B604{snow}" title="caption-fallback=flip-stay: the caption goes to the side with room" />

Where the other side has no room either, the second word says what happens there: `flip-push` moves the caption outward on that side, `flip-stay` leaves it over the lines. With a compact crop, `B367;B81` has its base in the way under it and its indicator in the way over it:

<Demo code="[crop=compact;caption-offset=-4;caption-fallback=flip-push]||B367;B81{bury}" title="flip-push: the caption is pushed out over the symbol" />

<Demo code="[crop=compact;caption-offset=-4;caption-fallback=flip-stay]||B367;B81{bury}" title="flip-stay: the caption stays over the indicator" />

The test counts the lines and dots of the words a caption is for, as places with no width: the stroke width and the size of a dot never move a caption. A word that no caption is for is not counted. What has to be free is the caption's row and the fixed distance before it: a line that reaches into either is in the way, and a line exactly where that distance starts is not.

On a picture with no crop, a symbol that keeps inside the band is in the way only with a negative offset. A shape placed outside the band (`C8:0,17`) can be in the way with an offset of 0 or more as well, and so can a symbol that reaches past a crop (see [Captions and crops](#captions-and-crops)). Where one of the words these captions are for is in the way, all captions that take the picture's values move together, so they stay on one row. A caption whose word writes its own offset or fallback is placed by itself. With a flip value they change side together, and a caption for the whole line goes with them.

### Size and colour: `caption-size`, `caption-color`

<Demo code="[caption-size=5]||B313{hi}" title="caption-size=5" />

`caption-size` is the size of the caption's letters, in grid units. Without it a caption has [the default size](#the-numbers).

<Demo code="[caption-color=red]||B313{hi}" title="caption-color=red" />

### On the picture and on a word

A word's value beats the picture's, for the caption written on that word:

<Demo code="[caption-size=2.5]||B313{hi}//[caption-size=5]|B291{yo}" title="The picture's size for the first caption, the word's own for the second" />

Captions on one row stand on one baseline, that of the largest of them, so a caption at a larger size moves the other captions of its row as well.

Written on a character or a part, a caption option has no caption to act on: it is kept in both saves, not acted on, and reported with [`MISPLACED_CAPTION`](/reference/warning-codes#misplaced-caption). `caption-span` belongs to a word only; written for the whole picture it is kept and reported the same way.

## The colour of a caption

<Demo code="[color=blue]||B313{hi}//[caption-color=green]|B291{yo}//[color=red]|B392{x}" title="Blue from the picture, green from its word's caption-color, red from its word's color" />

A caption takes the first colour it finds, in this order: the word's `caption-color`, the picture's `caption-color`, the word's `color`, the picture's `color`. So a caption follows the colour of its word unless you give it one of its own.

A word's link and the SVG attributes written on it do not reach its caption: the captions are drawn in a group of their own (`bliss-captions`), after the symbols. A word's background stays the box of its symbols and does not grow to hold the caption; its padding can lie behind the top of the caption's letters.

## How the picture grows

<Demo code="[grid]||B313{hi}" title="The picture grows by the caption's row" />

The picture keeps the band the symbols are in (or what a crop keeps of it) and grows by whatever of a caption's row lies outside it, and the margins go around all of it. A caption one zone in, inside the band, adds nothing. A `viewBox` you write yourself is kept as written. How much a picture grows, for a few inputs, is in [the numbers](#the-numbers).

### A wide caption gets room

<Demo code="B313{a long caption here}//B291" title="The caption is wider than its word" />

A caption wider than the words it is for gives them room: half of what they lack goes before the first word, half after the last, and the next word follows after the room. A whole-line caption wider than the line moves every word in by half of what the line lacks and widens the picture by all of it. On a picture with no word it gives the picture its width.

The words themselves do not change. A word's `width`, `baseWidth` and `advanceX` are what they were without the caption, and so is the size of its `bounds`; only where it stands moves: its `x`, and with it the `minX` and `maxX` of its `bounds`. The picture's own `width` and `baseWidth` hold the rooms, so `min-width` and `center` act on them.

## Captions and crops

<Demo code="[crop=compact]||B313;B81{feeling}" title="A caption under a compact crop" />

A caption is placed against what the crop kept, not against the symbols alone, and moves no crop at the top or the bottom. An automatic crop at a side never cuts a caption.

A crop makes the box smaller; it is not there to cut ink away. Where a symbol reaches past what a crop kept, and a caption grows the picture on that side, the symbol is drawn whole and the caption stands clear of it:

<Demo code="[crop-bottom=4]||B604{hi}" title="crop-bottom=4: the caption stands clear of the symbol" />

With `stay` the caption is left at the crop, over the symbol:

<Demo code="[crop-bottom=4;caption-fallback=stay]||B604{hi}" title="crop-bottom=4 with stay" />

`caption-offset` still counts from the crop. A crop that takes only empty space on the caption's side moves the caption with it: the row starts the same distance outside what the crop kept. A crop on the side away from the caption leaves the caption where it was.

A caption that a flip value moves to the other side grows the picture there, not on the side it left. That side is drawn as the crop draws it with no caption, so a symbol that reaches past the crop is cut there: `[crop-bottom=4;caption-fallback=flip-push]||B604{hi}` ends where `[crop-bottom=4]||B604` ends.

## What a save writes

`toString()` writes a caption as a block after its word, also where it was written as the option or set from a program:

```js
const builder = new BlissSVGBuilder('[caption=name]|B464');
console.log(builder.toString()); // B464{name}
```

The count stays in the word's bracket, a caption that a block cannot hold is written in the bracket, and a caption for the whole line stays a picture option:

```js
console.log(new BlissSVGBuilder('[caption-span=2]|B313{hi}//B291').toString()); // [caption-span=2]|B313{hi}//B291
console.log(new BlissSVGBuilder('[caption="a}/b"]|B313').toString()); // [caption=a}/b]|B313
console.log(new BlissSVGBuilder('[caption=hello]||B313').toString()); // [caption=hello]||B313
```

In `toJSON()` a word's caption is its option `caption`, and the count is `captionSpan`:

```js
const saved = new BlissSVGBuilder('B313{hi}//B291').toJSON();
console.log(saved.groups[0].options); // { caption: 'hi' }
```

## From a program

A caption is a word option, so the calls that set options set it. There is no separate method for captions:

```js
const builder = new BlissSVGBuilder('B513/B10//B464//B894;B81');
builder.group(0).setOptions({ caption: 'my name is', captionSpan: 3 });
console.log(builder.toString()); // [caption-span=3]|B513/B10{my name is}//B464//B894;B81

builder.group(0).removeOptions('caption', 'captionSpan');
console.log(builder.toString()); // B513/B10//B464//B894;B81
```

On the builder itself, `setOptions({ caption })` sets the whole-line caption. A caption given with `setTransientOptions`, on the builder or on a word, is drawn and never saved:

```js
const builder = new BlissSVGBuilder('B464');
builder.group(0).setTransientOptions({ caption: 'name' });
console.log(builder.svgCode.includes('bliss-captions')); // true
console.log(builder.toString()); // B464
```

`splitAt()` leaves a word's caption, its count and its other caption options with the first half. `mergeWithNext()` keeps the first word's caption, or takes the second's where only the second has one; where both have one, the second's is left out and reported with [`MULTIPLE_CAPTIONS`](/reference/warning-codes#multiple-captions). A merge leaves the line a word shorter, so a count kept from before can then reach past the last word, which is reported as any [count past the last word](#what-is-not-drawn) is.

## What is not drawn

Where a caption is not drawn, the build says why (a blank caption excepted), and the caption is kept in both saves wherever it has a place to be kept.

**A blank caption** is not drawn, adds no row and gives no warning:

<Demo code="B313{ }" title="A blank caption" />

Spaces at the ends of a caption are not drawn and do not count when it is centred (a no-break space does).

**A caption that belongs to no word** is reported with [`MISPLACED_CAPTION`](/reference/warning-codes#misplaced-caption). A block in the middle of a word is the caption of a character, which a caption cannot be:

<Demo code="B313{a}/B291" title="A block on a character: MISPLACED_CAPTION" />

It is kept, and saved in the character's bracket (`[caption=a]B313/B291`). The same goes for a caption on a part, and on a word that holds no character (`B313//{hi}`). A block written where a character belongs, with no character written there (`B313/{hi}`), has no character to be kept on: it is dropped, with the same warning.

**Two captions for one word** are reported with [`MULTIPLE_CAPTIONS`](/reference/warning-codes#multiple-captions). The option beats a block, and otherwise the first block wins; the caption that lost is not kept:

<Demo code="B313{a}{b}" title="Two blocks on one word: MULTIPLE_CAPTIONS" />

A counted caption that reaches a word with a caption of its own is reported the same way. Both are kept, and the counted one is not drawn:

<Demo code="[caption-span=2]|B313{a}//B291{b}" title="A counted caption reaching a word with its own: MULTIPLE_CAPTIONS" />

**A count past the last word** is reported with [`OUT_OF_RANGE_CAPTION_SPAN`](/reference/warning-codes#out-of-range-caption-span). It is kept as written, and the caption covers the words there are:

<Demo code="[caption-span=5]|B313{hi}//B291" title="A count of 5 on a line of 2 words: OUT_OF_RANGE_CAPTION_SPAN" />

**A line break** inside a caption is kept as written, drawn as a space, and reported with [`UNSUPPORTED_LINE_BREAK`](/reference/warning-codes#unsupported-line-break): a caption is drawn on one line.

```js
const builder = new BlissSVGBuilder('B313{one\ntwo}');
console.log(builder.warnings.map((warning) => warning.code)); // [ 'UNSUPPORTED_LINE_BREAK' ]
```

A value an option does not take (`[caption-position=left]`, `[caption-size=0]`) is reported with [`INVALID_OPTION_VALUE`](/reference/warning-codes#invalid-option-value) or [`OUT_OF_RANGE_OPTION_VALUE`](/reference/warning-codes#out-of-range-option-value), kept in both saves, and the caption is drawn as if the option were not written.

## A letter with no built-in shape

<Demo code="B313{Γεια}" title="A caption in Greek" />

The built-in letter shapes cover the letters, digits and punctuation of plain ASCII and the letters of [Latin & Cyrillic](/handbook/writing/latin-cyrillic). A caption with a letter outside them (here Greek) is drawn by your app's text drawer if it has one, and in a browser page by the device's own font, so in this page you see it in your device's font. Where neither is there, each such letter is drawn as an empty box and the build reports `MISSING_LETTER_SHAPES`. The steps are in [How Text Is Drawn](/handbook/writing/text-drawing).

## Captions on a communication board

A board of one picture per cell is not kept level by the library: each picture places its caption by its own symbols. With the same negative offset for every cell, the caption of a cell whose symbol leaves the zone empty stands in the zone, and the caption of a cell whose symbol reaches into it is pushed out:

<Demo code="[caption-offset=-4]||B313{feeling}" title="feeling (B313): the caption stands one zone in" />

<Demo code="[caption-offset=-4]||B604{snow}" title="snow (B604): the caption is pushed out" />

Side by side, the two captions are not on one row, and the two pictures are not as high as each other.

So check the cells with `measure()` first, and choose the caption settings for the whole board. The recipe below finds how far down the symbols of every cell reach, and gives all cells the one offset that clears the lowest of them, so no caption on the board moves:

```js
import { BlissSVGBuilder } from 'bliss-svg-builder';

const cells = [
  { code: 'B313', caption: 'feeling' },
  { code: 'B172', caption: 'bone' },
  { code: 'B604', caption: 'snow' },
];

// How far down the symbols of one cell reach: the furthest line of any word.
// measure() counts lines as having no width, as the caption's test does.
const lowestLine = (code) => {
  const builder = new BlissSVGBuilder(code);
  let lowest = -Infinity;
  for (let i = 0; builder.group(i); i++) {
    lowest = Math.max(lowest, builder.group(i).measure().bounds.maxY);
  }
  return lowest;
};

const lowest = Math.max(...cells.map((cell) => lowestLine(cell.code)));
console.log(lowest); // 18

// With no crop a picture keeps 0 to 20 and the offset counts from 20.
// Never above the earthline (16): one zone in at the most.
const captionOffset = Math.max(lowest, 16) - 20;
console.log(captionOffset); // -2

const board = cells.map(({ code, caption }) => {
  const builder = new BlissSVGBuilder(code);
  builder.setOptions({ captionOffset });
  builder.group(0).setOptions({ caption });
  return builder;
});

// Every cell is as high as the others, and every caption is on the same row.
const heights = board.map((builder) => builder.svgCode.match(/viewBox="([^"]*)"/)[1].split(' ')[3]);
console.log(new Set(heights).size); // 1
```

Other ways to a level board:

- **Offset 0**, the default, moves no caption on a board with no crop and no shape placed outside the band: every caption stands just under the band, on the same row in every cell, and every picture grows by the same row.
- **`stay`** never moves a caption either: with one offset for the board every caption is on the same row, drawn over the lines of any symbol that reaches into it.
- **A crop given as a number** gives every cell the same band. A symbol that reaches past it still pushes its caption, so measure the cells against the crop the same way. An automatic crop (`crop=auto`) hugs each picture's own symbols, so the band differs from cell to cell and any negative offset calls the fallback.

## The numbers

These numbers are written by a script from the library's code, so they are the ones a build uses. They show how the default size and the distance before a caption's row turn into the height of a picture.

<!-- caption-numbers:start -->
<!-- Written by docs/scripts/caption-numbers.mjs from the code in src/. Run it again rather than editing these lines. -->

|  | Grid units |
|---|---|
| The default caption size | 3.4 |
| The distance between the symbols and a caption's row, and between two rows | 0.75 |
| The height of a row, as a share of its size | 0.941 (0.736 above the baseline, 0.205 below) |
| The height of a row at the default size | 3.1994 |

| Option | From a program | Values | Default |
|---|---|---|---|
| `caption` | `caption` | a text | none |
| `caption-span` | `captionSpan` | a whole number, 1 or more | 1 |
| `caption-position` | `captionPosition` | `bottom`, `top` | `bottom` |
| `caption-offset` | `captionOffset` | a number of grid units, negative toward the symbols | 0 |
| `caption-fallback` | `captionFallback` | `push`, `stay`, `flip-push`, `flip-stay` | `push` |
| `caption-size` | `captionSize` | a number of grid units, above 0 | 3.4 |
| `caption-color` | `captionColor` | a colour | the colour of the caption's word |

With `push`, a caption that has a symbol in its way is placed as an offset of 0 places it: at the edge of the band. Where a symbol reaches past that edge, the caption is placed as if the band ended at the symbol's furthest line.

With `flip-push` or `flip-stay`, a caption that has a symbol in its way is first tried on the other side, with the offset counted there as it is on the side that was asked for: a negative number is toward the symbols on either side. Where that side has room, the caption stands there. Where it has none, `flip-push` places the caption as `push` does, on that side, and `flip-stay` leaves it where the offset puts it there.

The heights are those of the picture as built with no other option: the viewBox, margins included.

| Input | What it shows | Picture height | Grown by its captions |
|---|---|---|---|
| `B313` | a word alone | 21.5 | 0 |
| `B313{hi}` | a caption under its word | 25.4494 | 3.9494 |
| `[caption-position=top]\|\|B313{hi}` | a caption over its word | 25.4494 | 3.9494 |
| `[caption-size=5]\|\|B313{hi}` | a caption at another size | 26.955 | 5.455 |
| `[caption-offset=2]\|\|B313{hi}` | a caption moved away from the symbols | 27.4494 | 5.9494 |
| `[caption=hello]\|\|B313{hi}` | a word caption and a whole-line caption | 29.3988 | 7.8988 |
| `[caption-offset=-4]\|\|B313{hi}` | a caption one zone in, where the symbol leaves room | 21.5 | 0 |
| `[caption-offset=-4]\|\|B604{hi}` | a caption one zone in, where the symbol is in the way (`push`) | 25.4494 | 3.9494 |
| `[caption-offset=-4;caption-fallback=stay]\|\|B604{hi}` | the same with `stay` | 21.5 | 0 |
| `[crop-bottom=4]\|\|B604{hi}` | a crop that the symbol reaches past (`push`) | 23.4494 | 5.9494 |
| `[crop-bottom=4;caption-fallback=stay]\|\|B604{hi}` | the same with `stay` | 21.4494 | 3.9494 |
| `[caption-offset=-4;caption-fallback=flip-stay]\|\|B604{hi}` | a caption one zone in that goes to the other side, where the symbol leaves room | 21.5 | 0 |
| `[crop=compact;caption-offset=-4;caption-fallback=flip-push]\|\|B367;B81{hi}` | a symbol in the way on both sides (`flip-push`) | 21.4494 | 3.9494 |
| `[crop=compact;caption-offset=-4;caption-fallback=flip-stay]\|\|B367;B81{hi}` | the same with `flip-stay` | 17.5 | 0 |
<!-- caption-numbers:end -->
