# How Text Is Drawn

How the library turns a text into ink: an [inline text](/handbook/writing/inline-text) and a [caption](/handbook/writing/captions) alike.

## The four steps

<Demo code="B464{name}//!Karl!" title="A caption and an inline text, both drawn by the built-in letter shapes" />

A text here is a caption (`B464{name}`), or the letters that follow each other in a word (`!Karl!`), however they were written. For each text, the library tries four steps in this order:

1. **The built-in letter shapes.** Where every letter of the text has one, they draw all of it.
2. **Your app's text drawer**, a function you give the library with `BlissSVGBuilder.setTextDrawer()`, asked for the whole text.
3. **In a browser page, the device's own font**, written as an SVG `<text>` element, measured first.
4. **Letter by letter**: each letter with its built-in shape, else with what the text drawer draws for that letter alone, else as an empty box. The build then reports `MISSING_LETTER_SHAPES` once for the text.

The first of steps 1 to 3 that can draw the whole text draws all of it, so a word is not set in two fonts; only step 4 mixes them. Steps 1, 2 and 4 write shapes (`<path>`), so the picture looks the same in every viewer and survives conversion to an image such as PNG. Only step 3 writes a `<text>`. A text drawn as shapes is not text to a screen reader: where a picture's words should reach one, give them in [`svg-title` or `svg-desc`](/handbook/appearance/backgrounds-accessibility#accessible-labels).

The step that draws a text does not change what a save writes: `toString()` and `toJSON()` are the same whichever step drew it. It does not change the characters either: an inline text is one character for each letter, whichever step draws it. The height of the picture stays the same too. Its width follows the font that drew the text.

The demos on this page are built in your browser, so step 3 is there for them. This one is drawn in your device's font:

<Demo code="!Γεια!" title="Greek in an inline text: here in your device's font" />

Built in Node, with no text drawer, the same input is drawn by step 4:

```js
const builder = new BlissSVGBuilder('!Γεια!');
console.log(builder.svgCode.includes('<text')); // false
console.log(builder.warnings.map((warning) => warning.code)); // [ 'MISSING_LETTER_SHAPES' ]
```

The older [X spelling](/handbook/writing/latin-cyrillic#the-x-spelling) of a text is the same text, and takes the same four steps:

<Demo code="Xλόγος" title="Xλόγος is the text !λόγος!" />

## Step 1: the built-in letter shapes

<Demo code="!Hej, Karl!//!12:30!" title="Letters, punctuation and digits from the built-in shapes" />

The built-in shapes cover every character of plain ASCII (the letters, the digits, the punctuation and the space) and the letters of [Latin & Cyrillic](/handbook/writing/latin-cyrillic). They are filled outlines stored in the library, so no font is needed where the picture is made or shown.

An inline text stands on the earthline at the size of the built-in letters; a caption is drawn at its own size, `caption-size`.

## Step 2: a text drawer

`BlissSVGBuilder.setTextDrawer(drawer)` hands the library a function that draws the text the built-in shapes cannot. There is one drawer at a time, for every builder, as there is one set of definitions. `setTextDrawer(null)` takes it away again, and a value that is neither a function nor `null` throws a `TypeError`.

The function has this shape:

```ts
(text: string, size: number) => { path: string, advance: number } | null
```

- `text` is the text to draw, and `size` its size in grid units: the size of the built-in letters for an inline text, the caption's size for a caption.
- `path` is the whole text as one SVG path, in grid units at that size, with the baseline at y = 0, y growing downward, and the text starting at x = 0. It may use the commands M, L, H, V, Q, T, C, S and Z, absolute or relative.
- `advance` is how far the text advances, in the same units: a number, 0 or more.
- `null` means "cannot draw this text". The function never answers a box or another stand-in for a letter it does not have; the library draws the boxes.

The library reads these as "cannot draw" too: a function that throws (a build never throws what the function throws), and an answer that is not what the shape says, such as a path that is no string, holds an arc (A) or cannot be read, an advance that is no number, not finite or below 0, or a promise. The build does not wait, so the function answers at once: load the font first, then hand over the drawer.

The function is asked for the whole text first. Where it answers `null`, it is asked again in step 4, for each letter of the text that has no built-in shape. It is never asked for a text the built-in letters draw whole:

```js
const asked = [];
BlissSVGBuilder.setTextDrawer((text) => {
  asked.push(text);
  return null;
});

new BlissSVGBuilder('!Karl!');
console.log(asked); // []

new BlissSVGBuilder('!aΓb!');
console.log(asked); // [ 'aΓb', 'Γ' ]

BlissSVGBuilder.setTextDrawer(null);
```

Where it answers for an inline text, it is asked more: for the text through each letter, and for each letter alone. Their `advance` says where each letter stands, which is what gives every letter a box of its own. In a text of more than sixteen letters it is asked for shorter parts, never more than sixteen letters: for a letter past the sixteenth, the text from the last space through that letter, or the sixteen letters that end with it where no space is that near. So a long text takes time by its length. A caption has no characters, so for a caption it is asked for the whole text only:

```js
const asked = [];
BlissSVGBuilder.setTextDrawer((text) => {
  asked.push(text);
  return { path: 'M0,0L2,-3L4,0Z', advance: 2.5 * text.length };
});

new BlissSVGBuilder('!λμν!');
console.log(asked); // [ 'λμν', 'λ', 'λμ', 'μ', 'ν' ]

BlissSVGBuilder.setTextDrawer(null);
```

An inline text it draws stands by its advance, as built-in letters stand by the room their font gives them: the box of each letter is its share of the advance, less the same small amount at each side as for a built-in letter. A caption is centred by its ink. In a text drawn letter by letter (step 4), what it draws for one letter stands by its ink, a letter gap from the letters on either side.

`letter-space` does not move the letters of a text the drawer draws: the text comes back as one finished outline, and keeps the spacing of its font.

It is asked once for a text at a size while one picture is built, and again by every later build or change of a builder (`addGroup()`, `setOptions()` and the like). A picture already built keeps what it was drawn with, also after `setTextDrawer(null)`; its next change draws with whatever is set then.

A text drawer is the way to a picture that is the same everywhere. Its drawing is shapes, and it comes before the device's font, so with a font of your choice behind it a text is drawn the same in a browser, in a worker and on a server.

### A text drawer made with fontkit

[fontkit](https://github.com/foliojs/fontkit) reads a font file (`.ttf`, `.otf`, `.woff`, `.woff2`) and runs in Node and in a browser. This file makes a text drawer from a font that fontkit has opened. The library's own tests run this same file, so what you see here is what is tested:

<<< @/../tests/fixtures/text-drawer-recipe.js

A letter the font does not have makes the drawer answer `null` for the text, so the text goes on to the next step.

In Node, open the font file with `fontkit.openSync()`:

```js
import * as fontkit from 'fontkit';
import { BlissSVGBuilder } from 'bliss-svg-builder';
import { textDrawerFrom } from './text-drawer-recipe.js';

const font = fontkit.openSync('fonts/LiberationSans-Regular.ttf');
BlissSVGBuilder.setTextDrawer(textDrawerFrom(font));

const builder = new BlissSVGBuilder('B313{Γεια}');
console.log(builder.warnings); // []
```

In a browser, fetch the font's bytes and hand them to `fontkit.create()`:

```js
import * as fontkit from 'fontkit';
import { BlissSVGBuilder } from 'bliss-svg-builder';
import { textDrawerFrom } from './text-drawer-recipe.js';

const response = await fetch('/fonts/LiberationSans-Regular.ttf');
const font = fontkit.create(new Uint8Array(await response.arrayBuffer()));
BlissSVGBuilder.setTextDrawer(textDrawerFrom(font));

console.log(new BlissSVGBuilder('!Γεια!').warnings); // []
```

Liberation Sans is the font the built-in letters come from, and it has Greek and Cyrillic. Any font fontkit reads will do, for the scripts you need.

## Step 3: the device's own font

<Demo code="B313{Γεια}" title="A Greek caption: here in your device's font" />

Where the library runs in a browser page, a text that neither the built-in shapes nor a text drawer can draw is written as one SVG `<text>` element in the font stack `'Liberation Sans', sans-serif`: the font the built-in letters come from where the device has it, else the device's own sans-serif.

Before the text is placed, the browser is asked how long it is and where its ink lies: the text is drawn on a canvas that is never shown, and the pixels are read back. An inline text stands by its length, as built-in letters stand by the room their font gives them, and each of its letters gets its place from the length of the text up to that letter. In a script whose letters join, such as Arabic, a letter's place is approximate; the drawing is not affected. A caption is centred by its ink and given its room by its ink.

**One letter styled, or a letter spacing.** A text is written whole, in one `<text>` element, as long as nothing is written for a single letter. A letter with something of its own (a colour, a position, a link) is drawn apart from its neighbours, at its own place. With a `letter-space` other than 0 the text is written letter by letter, one `<tspan>` for each letter at its own place, so that every browser spaces it the same. A text read right to left, such as Arabic or Hebrew, is not: it stays whole and keeps its font's spacing.

**Only in a browser page.** The `<text>` is written only where the program that measures it is the one that draws it: a page in a browser, shown or not. Not in a web worker, not on a server or in Node, and not in a DOM made in JavaScript such as jsdom or happy-dom, with a canvas package or without. Those take step 4.

**The picture then depends on the fonts of whatever shows it.** A picture with a `<text>` that is saved and shown later, on another device or by another program (an image converter, an editor), is drawn with the fonts there, and a text may then be longer or shorter than the room it was given.

**A private tab or fingerprint protection.** Where the browser hides or scrambles what a canvas holds, the ink cannot be read back. A caption is then centred and given its room by its length, with the font's own air at both ends. An inline text stands by its length in any case. There is no warning. Where a page has no canvas at all, the text takes step 4.

**A measurement costs a little, once.** The first build with a text that has not been measured yet measures it: about half a millisecond for a short word, more for a long text. An inline text is also measured up to each of its letters, so a long one costs more. The answer is kept, so the next picture with the same text, at the same size, is not measured again. The library keeps a limited number of answers, and drops them when the fonts of the page change.

**Page style.** Everything of a page's style that could move the ink after it was measured is set in the element's own `style` attribute (family, size, weight, spacing and the rest), and the element carries the language of the page (`<html lang>`), which a browser uses to choose its fonts. So ordinary page rules do not move a device text. Three kinds still do: a page rule that transforms or hides the library's text elements, one that sets `-webkit-locale` on them, and one that uses `!important`.

**A font that arrives later.** The library notices when the fonts of the page change: the next build or change measures again and uses the font that has arrived. A picture already built is not redrawn; build it again once the font is there, for example after `document.fonts.ready`.

**Not before the first paint.** A build is synchronous and does not wait, so when it runs is up to the page. Build pictures that may hold a device text after the page has been painted once, not while it is still loading: a text measured before the first paint can be measured in a stand-in font and then drawn in another. One way is to build from a frame after the first one:

```js
requestAnimationFrame(() => requestAnimationFrame(() => {
  const builder = new BlissSVGBuilder('B313{Γεια}');
  document.querySelector('#picture').innerHTML = builder.svgCode;
}));
```

The inner callback runs in the next frame, after the page has been painted.

## Step 4: letter by letter

<Demo code="!aΓb!" title="In Node: a, an empty box, b" />

What is left is drawn letter by letter: each letter with its built-in shape, else with what the text drawer draws for that letter alone, else as an empty box. In your browser the demo above is drawn by step 3; built in Node it is the letters a and b with a box between them.

A box is 2 wide and 4 tall in an inline text, scaled to the size in a caption, and stands on the line the letters stand on, a letter gap from its neighbours. It is a line in the colour of the text, never filled.

The build reports [`MISSING_LETTER_SHAPES`](/reference/warning-codes#missing-letter-shapes) once for the text, naming each letter that is drawn as a box once. Its `source` is the text in the text spelling, whichever way it was written (`!Γεια!`, and `!λ!` for the older `Xλ`), or `caption=Γεια` for a caption.

```js
const [warning] = new BlissSVGBuilder('B313/!Γεια!').warnings;
console.log(warning.code); // MISSING_LETTER_SHAPES
console.log(warning.message); // No letter shape for "Γ", "ε", "ι", "α" in an inline text: each is drawn as an empty box.
console.log(warning.source); // !Γεια!
```

A letter with no built-in shape reports the bottom of a letter that descends as its own bottom (17.18 in an inline text), whatever draws it, since what draws it on another occasion may descend. So the height of its box does not change when a text drawer or a browser draws it.
