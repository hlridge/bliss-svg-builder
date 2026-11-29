# Programmatic Mutation

Build and modify Bliss compositions programmatically: add glyphs, rearrange parts, change options, all from JavaScript.

## Why Mutate?

Sometimes a static DSL string isn't enough. You might need to:

- Build compositions step by step from user input
- Add or remove glyphs in a dynamic UI
- Apply conditional styling based on application state
- Transform existing compositions programmatically

The mutation API lets you do all of this on a live builder instance, with every change immediately reflected in the SVG output.

## The Element Tree

Every composition has a three-level hierarchy:

```
Builder
 └─ Glyph Groups (words)
     └─ Glyphs (characters)
         └─ Parts (components within a character)
```

For example, `B313/B1103//B431;B81` creates:

- **Group 0**: B313, B1103
- **Group 1**: one glyph with parts B431 and B81

Character-level indicators (`;`) are parts within a glyph, marked with `isIndicator: true`. A word-level indicator (`;;`) is different: it is stored on its group as a reversible `wordIndicators` overlay and resolved onto the head glyph only when the SVG is rendered, so it has no part node in the tree. See [How `;;` is stored and serialized](/reference/dsl-syntax-quick-reference#how-is-stored-and-serialized) for details.

## Navigating the Tree

The builder provides methods to get live handles into this tree:

```js
const builder = new BlissSVGBuilder('B313/B1103//B431');

builder.group(0);  // first glyph group → B313/B1103
builder.group(1);  // second glyph group → B431
builder.glyph(0);  // first glyph across all groups → B313
builder.glyph(2);  // third glyph → B431
```

Handles can navigate deeper:

```js
builder.group(0).glyph(1);  // B1103 within first group
builder.glyph(0).part(0);   // first part of B313
```

A glyph you [define](/handbook/writing/custom-codes#characters-glyphs) with `type: 'glyph'` is one part too, named after it, as a built-in character is: in `SMILEY;B81`, `glyph(0).part(0)` is `SMILEY` and `part(1)` is `B81`. What the definition draws belongs to the definition, so to change it, change the definition.

Negative indices count from the end:

```js
builder.group(-1);   // last group
builder.glyph(-1);   // last glyph
builder.glyph(-2);   // second-to-last glyph
```

Out-of-range indices return `null`:

```js
builder.group(99);  // null
```

### Finding Elements by Key

Use `getElementByKey()` with keys from a snapshot:

```js
const snap = builder.snapshot();
const key = snap.children[0].children[0].key;
const handle = builder.getElementByKey(key);
```

## Adding Content

### Starting from an Empty Builder

The constructor accepts no arguments, creating an empty builder you can populate programmatically:

```js
const builder = new BlissSVGBuilder();
builder.addGlyph('B313');
builder.addGlyph('B1103');
// equivalent to new BlissSVGBuilder('B313/B1103')
```

### Adding Glyph Groups

`addGroup()` appends a new glyph group with automatic spacing:

```js
const builder = new BlissSVGBuilder('B313');
builder.addGroup('B431');
// now equivalent to 'B313//B431'
```

### Adding Glyphs

Add to the last group with the builder's `addGlyph()`:

```js
const builder = new BlissSVGBuilder('B313');
builder.addGlyph('B1103');
// now equivalent to 'B313/B1103'
```

Or add to a specific group via its handle:

```js
builder.group(0).addGlyph('B291');
```

Insert at a specific position:

```js
builder.group(0).insertGlyph(0, 'B431'); // prepend
```

### Adding Parts

Add parts to compose characters inline:

```js
const builder = new BlissSVGBuilder('H');
builder.glyph(0).addPart('C8');
// now equivalent to 'H;C8'
```

The builder also has a shorthand that appends to the last glyph of the last group:

```js
const builder = new BlissSVGBuilder('B313');
builder.addPart('B81');
// appends B81 to B313, equivalent to 'B313;B81'
```

Insert at a specific position:

```js
builder.glyph(0).insertPart(0, 'B81'); // prepend
```

## One Unit per Call

Every add, insert, and replace method takes exactly one unit of its own level: one word group, one character, or one part. A code that spans more than one unit throws instead of keeping part of it, so a mistake never silently drops content:

```js
const builder = new BlissSVGBuilder('B313');

builder.addGroup('B431//B291');
// Error: Expected a single group, but code "B431//B291" produced 3 groups

builder.addGroup('B431');  // one call per word
builder.addGroup('B291');
```

The character-level methods (`addGlyph`, `insertGlyph`, `replaceGlyph`, `replace` on a glyph handle) reject content that belongs above the character: multi-character codes, defined word names, word options (`[color=red]|B313`), word indicator lists (`B291;;B81`), and document options (`[color=red]||B313`). The fix is the same in every case: style the character itself (`[color=red]B313` or the `opts` parameter), apply indicators with `applyIndicators()` on the word, set document options on the builder input, or use `addGroup()` for word content (the artifact errors each name their own alternative; the multi-character and word-name errors report only the count).

The part-level methods (`addPart`, `insertPart`, `replacePart`, `replace` on a part handle) go further: a part references a single shape, so alongside multi-part codes they reject every artifact from above the part, a head marker (`^`), a word indicator list (`;;`), word options, document options, and any other `|` outside an option bracket (`|B313`, `B313|B431`), since `|` and `||` only end the options of a word or of the input. Passing a whole word to `addPart` is the lone exception, kept as a failed part with a `WORD_AS_PART` warning rather than thrown.

To build from a defined word name and fuse it into a neighboring word, go through the group level:

```js
BlissSVGBuilder.define({ MYWORD: { codeString: 'B313/B1103' } });

const text = new BlissSVGBuilder('B291');
text.addGlyph('MYWORD');       // Error: 'MYWORD' produces 2 glyphs
text.addGroup('MYWORD');       // the word becomes its own group
text.group(0).mergeWithNext(); // then fuse it into the previous word
```

A non-string code throws a `TypeError` naming the method, and so does a non-object `opts` (a string, number, boolean, or array; `null`/`undefined` mean "no options"). A rejected call leaves the builder unchanged. Out-of-range indices are still silently ignored, except that an insert past either end inserts at that end, and calling a method on the wrong handle level is still a no-op; see the [API reference](/reference/api-documentation#one-unit-per-mutation-call) for the full contract.

## Empty Slots

Sometimes you want structure before content: a placeholder word to fill in later, or a cleared character position. An omitted or empty code creates exactly that at group and character level:

```js
const builder = new BlissSVGBuilder('B313');

builder.addGroup('');               // an empty word group
builder.group(1).addGlyph('B431');  // fill it later
```

Empty slots are first-class: they render nothing, add no width, appear in `.groups` and `group(i)`, and round-trip through `toJSON()`. Adding a part to an empty word wraps the part in a new character automatically:

```js
const builder = new BlissSVGBuilder();
builder.addGroup('');
builder.group(0).addPart('B431'); // the group now holds one character with one part
```

Replacing with an empty code is destructive on purpose: `replaceGroup(0, '')` and `replaceGlyph(0, '')` swap the target for an empty slot rather than doing nothing. Use it to clear a position while keeping it.

Parts are the one level with no empty state: a part is a reference to a shape, not a container that can stand empty. `addPart('')` throws, and the error points you to `addGlyph('')` when you want to reserve an empty slot.

One thing to know when serializing: `toJSON()` keeps every empty slot, but a bare empty group or glyph has no DSL token, so it does not survive a `toString()` round-trip. An options-carrying empty does: an empty group serializes as `[color=red]|`, an empty glyph as `[color=red]` (unless you save [without options](/reference/api-documentation#saving-without-options)). Prefer `toJSON()` for saving documents that use empty slots.

## Modifying Content

### Replacing Elements

Replace a glyph or part with new content:

```js
const builder = new BlissSVGBuilder('B313/B1103');
builder.glyph(0).replace('B431');
// now equivalent to 'B431/B1103'
```

An empty code swaps in an empty slot instead of doing nothing (see [Empty Slots](#empty-slots)).

### Setting Options

Merge options onto any element:

```js
builder.glyph(0).setOptions({ color: 'red' });
builder.group(0).setOptions({ strokeWidth: 0.6 });
```

Options use camelCase keys, the same keys as [programmatic options](/handbook/syntax-options/programmatic-options), and the hyphenated spelling works here too.

### Removing Options

Remove specific options by key:

```js
builder.glyph(0).removeOptions('color');
```

Either spelling removes a name the library or a standard owns, whichever way it was set, so `removeOptions('strokeWidth')` clears a `stroke-width` and `removeOptions('stroke-dasharray')` clears a `strokeDasharray`. A name of your own has no second spelling to resolve to, so remove it under the name you set it with. Its two spellings are two attributes, and removing one leaves the other: after `setOptions({ dataBlissId: 7, 'data-bliss-id': 8 })` both are live, and `removeOptions('dataBlissId')` clears only the one it names.

Naming `x` or `y` removes a position, and a position has a second spelling that is not an option at all: a part's `CODE:x,y` coordinate. Both are cleared, since they are [one value](/handbook/appearance/positioning#one-value-two-spellings).

The options a code brings by its definition stay, because they are part of the code: `REFSQUARE` and `ANCHORRING` draw a dotted line by definition, a code you define draws with its [own options](/handbook/writing/custom-codes#a-definition-s-own-options), and removing one of those keys returns it to the definition's value. Override it instead to change it (`[stroke-dasharray=none]>REFSQUARE` draws the square solid).

### Clearing Options

`clearOptions()` removes all of an element's options at once, and `clearAllOptions()` does it for the whole composition, global options included:

```js
const builder = new BlissSVGBuilder('[color=red]||[stroke-width=0.8]|B291;[x=3;color=blue]>C8');

builder.glyph(0).part(1).clearOptions();
builder.toString(); // '[color=red]||[stroke-width=0.8]|B291;C8:3'

builder.clearAllOptions();
builder.toString(); // 'B291;C8:3'
```

An option here is anything `toString()` writes inside a bracket. The part keeps its coordinate, because the string writes that outside one (`C8:3`), and a character keeps its kerning the same way. Removing by name is different there: `removeOptions('x')` on that part would take the coordinate, and `removeOptions('relativeKerning')` takes a character's kerning. A character's or a word's own position is written in a bracket (`[x=2]B291`), so clearing takes it with the other options.

Clearing an element leaves what sits inside it alone, so a character's parts keep their own options, while a word's clear also reaches the options inside its word-level (`;;`) indicators. Neither call touches `key`s, transient options or the options a code brings by its definition. After `clearAllOptions()` the builder saves exactly what `toString({ omitOptions: true })` saved before: see [Saving without options](/reference/api-documentation#saving-without-options).

### Global Options

The builder has its own `setOptions` and `removeOptions` for the global options, the ones the string writes before `||`, so changing one does not mean building a new builder:

```js
const builder = new BlissSVGBuilder('[color=red]||B313');

builder.setOptions({ color: 'blue', grid: true });
builder.toString(); // '[color=blue;grid]||B313'

builder.removeOptions('color');
builder.toString(); // '[grid]||B313'

builder.removeOptions('grid');
builder.toString(); // 'B313'
```

`setOptions` takes what the constructor's [options argument](/handbook/syntax-options/programmatic-options) takes, `{ defaults, overrides }` included, and stores what that argument would. Repeated calls merge. `x` and `y` move the whole composition, and kerning (`relativeKerning`, `absoluteKerning`), which belongs to a character, is refused with a warning. Full detail: [`setOptions(opts)` and `removeOptions(...keys)`](/reference/api-documentation#setoptions-opts-and-removeoptions-keys).

### Transient Options

Sometimes a value belongs to what is on screen rather than to the composition itself: a highlight on the character the user has selected, the index an editor needs on each part to work out what was clicked, a display width so a one-symbol board is not drawn tiny. None of that should end up in the string the user copies, shares or saves.

`setTransientOptions` is that second channel. It renders, and it never serializes:

```js
const builder = new BlissSVGBuilder('B291/B99');

builder.setTransientOptions({ minWidth: 40 });            // display width, whole SVG
builder.glyph(0).setTransientOptions({ color: 'blue' });  // selection highlight
builder.part(0).setTransientOptions({ 'data-part-index': '0' });

builder.toString();  // 'B291/B99' — none of it is here
```

Deselecting is `removeTransientOptions('color')`, and the character goes back to whatever the composition says, with nothing to undo and nothing marked as changed.

These are ordinary options that happen not to serialize, so named options such as `minWidth` work here too, not only pass-through attributes. A transient value wins over a normal option of the same key. There is deliberately no DSL spelling: the DSL string is the serialized form, so anything writable there would serialize.

A few keys are refused, with a warning rather than a silent no-op, because the library reads them while building the composition rather than while drawing it: `x`, `y`, the two kerning options, and `key`. Set those with `setOptions`.

Full detail, including precedence and what happens on a JSON round trip: [Transient Options](/reference/api-documentation#transient-options).

## Removing Content

`remove()` deletes an element from its parent:

```js
const builder = new BlissSVGBuilder('B313/B1103//B431');
builder.glyph(1).remove();
// now equivalent to 'B313//B431'
```

Removal cascades automatically:
- Removing the **last glyph** in a group removes the group (and its space)
- Removing the **last part** in a glyph removes the glyph

```js
const builder = new BlissSVGBuilder('B313//B431');
builder.glyph(1).remove(); // B431 was the only glyph in group 1
// now equivalent to 'B313' (group and space removed)
```

### Non-Cascading Removal with `detach()`

Sometimes you want to remove an element without cascade cleanup. `detach()` does a plain splice: it disconnects the node from its parent and nothing more.

```js
const builder = new BlissSVGBuilder('B313//B431');
builder.glyph(1).detach(); // removes B431 but leaves the empty group and space
```

Compare with `remove()`:

| Method | Behavior |
|--------|----------|
| `remove()` | Cascades: empty parents and adjacent spaces are cleaned up |
| `detach()` | Plain splice: just disconnects from parent, no cleanup |

Use `detach()` for fine-grained structural control. You can compose it with navigation instead of needing separate raw methods:

```js
builder.group(0).glyph(1).detach();  // plain-splice a glyph from a group
builder.glyph(0).part(2).detach();   // plain-splice a part from a glyph
```

Like `remove()`, `detach()` returns `undefined` and cannot be chained. It can leave empty containers behind; an empty group or glyph is a first-class state that renders nothing and stays visible to navigation (see [Empty Slots](#empty-slots)). This is intentional for fine-grained structural control.

### Parent-Centric Remove and Replace

Instead of getting a handle and calling `remove()` on it, you can operate by index from the parent:

```js
// Remove/replace glyphs within a group
builder.group(0).removeGlyph(-1);           // remove last glyph
builder.group(0).replaceGlyph(0, 'B431');   // replace first glyph

// Remove/replace parts within a glyph
builder.glyph(0).removePart(-1);            // remove last part
builder.glyph(0).replacePart(0, 'B81');     // replace first part
```

The parent-centric methods return the parent handle (not `undefined`), so they can be chained.

### Builder Group Operations

The builder provides direct methods for removing and replacing groups:

```js
builder.removeGroup(-1);                          // remove last group
builder.replaceGroup(0, 'B431', { color: 'red' }); // replace first group
builder.insertGroup(1, 'B291');                    // insert at position 1
```

Clear everything:

```js
builder.clear();
```

## Raw Element Access

The managed API (`group()`, `addGroup()`, `removeGroup()`) auto-manages space groups between words. For direct control, including access to space groups, use the raw element API.

### Navigating All Elements

`element()` accesses all groups by raw index, including spaces:

```js
const builder = new BlissSVGBuilder('B313//B431');
// Raw layout: [word group] [space group] [word group]

builder.element(0);  // first word group (B313)
builder.element(1);  // space group (TSP)
builder.element(2);  // second word group (B431)
builder.element(-1); // last group
builder.elementCount; // 3
```

Both return the same `ElementHandle`. The only difference is indexing:

| Navigation | Indexing |
|------------|---------|
| `builder.group(i)` | Skips space groups (word 0, word 1, ...) |
| `builder.element(i)` | Raw index over all groups including spaces |

Space management is a property of the **builder-level CRUD methods**, not the handles:

| CRUD methods | Manages spaces? |
|-------------|----------------|
| `addGroup` / `insertGroup` / `removeGroup` | Yes (auto-inserts/removes space groups) |
| `addElement` / `insertElement` / `removeElement` | No (plain splice) |

### Modifying Raw Elements

Insert, remove, and replace by raw index with no automatic space management:

```js
// Insert a space between two adjacent word groups
builder.insertElement(1, 'SP');

// Append a raw group (no auto-space inserted)
builder.addElement('B291');

// Remove a space group (the words on either side stay two words; toString() writes them as one)
builder.removeElement(1);

// Replace a space with a different type
builder.replaceElement(1, 'QSP');
```

`SP` is the standard space code. In a string it becomes `TSP` (standard word spacing), or `QSP` (reduced spacing) before a punctuation mark. These raw methods read the code on its own, with nothing after it, so `SP` always becomes `TSP` here: pass `QSP` yourself for the space before a punctuation mark.

### Inspecting Space Groups

Space groups are identified in snapshots with the `isSpaceGroup` flag:

```js
const snap = builder.snapshot();
snap.children.forEach(child => {
  if (child.isSpaceGroup) {
    console.log('space group at index', child.index);
  }
});
```

Handles returned by `element()` are standard group handles. All existing methods work on them: `glyph()`, `addGlyph()`, `removeGlyph()`, `setOptions()`, `remove()`, `detach()`.

## Space Manipulation

### Splitting Words

`splitAt()` divides a word group into two separate words with a space between:

```js
const builder = new BlissSVGBuilder('B313/B1103/B431');
builder.group(0).splitAt(2);
// now equivalent to 'B313/B1103//B431'
```

The handle stays on the first half (the original group). Access the second half via `builder.group(1)`. The first half retains the original options object. The second half receives a shallow copy with the same values, except the word's [caption](/handbook/writing/captions): the caption, its `captionSpan` and the five options that place and style it stay with the first half alone. So splitting `[caption-color=red;color=blue]|B313/B1103{hi}` after its first character gives `[caption-color=red;color=blue]|B313{hi}//[color=blue]|B1103`.

A word-level (`;;`) indicator overlay stays with the first half while the character it is drawn on stays there, and the second half gets none. A split at or before that character drops the overlay and adds a `DROPPED_WORD_INDICATOR` entry to `builder.warnings`, so the indicator never jumps to another character. A head marker (`^`) that lands in the second half is dropped. Splitting `B313/B431;;B81` at 1 gives `B313;;B81//B431`; splitting `B313/B1103^;;B86` at 1 gives `B313//B1103`, with the warning.

### Merging Words

`mergeWithNext()` absorbs the next word group into the current one, removing spaces in between:

```js
const builder = new BlissSVGBuilder('B313//B431');
builder.group(0).mergeWithNext();
// now equivalent to 'B313/B431'
```

The merged word keeps the first word's options. The absorbed word's options are discarded, except a [caption](/handbook/writing/captions): where only the absorbed word has one, the merged word takes it, with the absorbed word's caption options in place of its own (`B313//[caption-color=red]|B431{b}` merges to `[caption-color=red]|B313/B431{b}`). Where both words have one, the first word's is kept, and the absorbed word's is reported with [`MULTIPLE_CAPTIONS`](/reference/warning-codes#multiple-captions): `B313{a}//B431{b}` merges to `B313/B431{a}`. If there is no next word group, or the next word group is [empty](#empty-slots), `mergeWithNext()` is a no-op (an empty group itself absorbs its next word normally).

Likewise, the merged word keeps the first word's word-level (`;;`) indicator overlay. A `;;` overlay on the absorbed word is dropped, and a `DROPPED_WORD_INDICATOR` entry is added to `builder.warnings` so the loss is visible.

## Indicator Operations

Indicators mark a glyph's grammatical role (action, description, thing). The mutation API provides dedicated methods for managing indicators with the same semantic preservation behavior as the DSL's `;;` syntax.

### Applying Indicators

Replace all indicators on a glyph with `applyIndicators()`:

```js
const builder = new BlissSVGBuilder('B291');
builder.glyph(0).applyIndicators('B86');
// now equivalent to 'B291;B86'
```

Multiple indicators use semicolon-separated codes:

```js
builder.glyph(0).applyIndicators('B81;B86');
```

Non-indicator codes in the argument are filtered out with a per-code warning, matching DSL behavior; a call whose codes are all invalid is refused and changes nothing on a glyph handle (see [Validation and no-ops](#validation-and-no-ops) below for the one group-level exception).

An empty code (omitted, `''`, or whitespace-only) is the deliberate empty set: on a glyph handle it behaves exactly like `clearIndicators()`; on a group handle it stores the empty `;;` overlay (see [Word-Level Indicators](#word-level-indicators)).

### Semantic Preservation

Semantic indicators (thing, abstract) are automatically preserved when you replace indicators, unless the new indicators already include one:

```js
const builder = new BlissSVGBuilder('B291;B97'); // B97 = thing indicator
builder.glyph(0).applyIndicators('B81');
// B97 preserved: now 'B291;B81;B97'
```

To strip the semantic indicator, pass `{ stripSemantic: true }`:

```js
builder.glyph(0).applyIndicators('B86', { stripSemantic: true });
// B97 removed: now 'B291;B86'
```

### Clearing Indicators

Remove all grammatical indicators with `clearIndicators()`. It is the pure undo: semantic indicators are always preserved (it takes no `stripSemantic`):

```js
const builder = new BlissSVGBuilder('B291;B86;B97');
builder.glyph(0).clearIndicators();
// B86 removed, B97 preserved: now 'B291;B97'
```

To clear everything including the semantic, use the empty apply with `stripSemantic`:

```js
builder.glyph(0).applyIndicators('', { stripSemantic: true });
// now 'B291'
```

### Word-Level Indicators

Call `applyIndicators()` / `clearIndicators()` on a **group** handle to manage a word-level (`;;`) indicator. The group-level call stores a reversible overlay on the word rather than baking onto a glyph, so the base glyphs stay intact and a later clear restores them:

```js
const builder = new BlissSVGBuilder('B291/B303');
builder.group(0).applyIndicators('B86');
// equivalent to the DSL 'B291/B303;;B86'
```

```js
builder.group(0).clearIndicators();
// removes the overlay, back to 'B291/B303'
```

Clearing is the undo of applying: any character-level indicators the head glyph carried before the overlay hid them show again.

An empty apply is the third overlay state — the deliberately empty `;;`, which hides the head's own character-level indicators without adding any:

```js
builder.group(0).applyIndicators('');
// equivalent to the DSL 'B291/B303;;'
```

On an apply, pass `{ stripSemantic: true }` for the `;;!` strip form (`applyIndicators('', { stripSemantic: true })` is the bare `;;!`), or `{ flatten: true }` to bake the indicator onto the head glyph's parts instead of keeping the reversible overlay.

### Validation and no-ops

Indicator calls never fail silently. `applyIndicators()` validates its codes at both levels: a recognized non-indicator warns `NON_INDICATOR_AS_WORD_INDICATOR` on a group handle and `NON_INDICATOR_AS_CHARACTER_INDICATOR` on a glyph handle (an unknown code warns `UNKNOWN_CODE`), and only real indicators apply. A call whose codes are all invalid is refused: the element keeps its indicators unchanged, and the per-code warnings are the only effect. One deliberate exception: on a group handle, `{ stripSemantic: true }` is itself valid overlay content, so an all-invalid apply with it still stores the `;;!` strip overlay — matching the DSL `WORD;;!ZZ9`, where the bad code drops and the `!` stays. A call that cannot apply or remove anything for structural reasons (clearing a glyph that has no indicators, clearing a group that has no `;;` overlay, targeting a space glyph) records a `NOOP_INDICATOR_MUTATION` warning in `builder.warnings`. See [Warning Codes](/reference/warning-codes).

### Inspecting Indicators

The `isIndicator` getter on part handles returns whether a part is an indicator:

```js
const builder = new BlissSVGBuilder('B291;B86');
builder.glyph(0).part(0).isIndicator; // false (B291 is base)
builder.glyph(0).part(1).isIndicator; // true  (B86 is indicator)
```

`indicatorLevel` and `indicatorKind` classify an indicator part (both `null` for non-indicators):

```js
builder.glyph(0).part(1).indicatorLevel; // 'character'   (a ; indicator)
builder.glyph(0).part(1).indicatorKind;  // 'grammatical' (vs 'semantic' for a thing/abstract root)
```

A part handle never reports `'word'`: a `;;` overlay has no raw part node, so word-level indicators are classified on the resolved `snapshot()` tree instead. See the [API reference](/reference/api-documentation#indicatorlevel-indicatorkind).

## Chaining

Builder methods return the builder, so you can chain into builder properties:

```js
const svg = new BlissSVGBuilder('B313')
  .addGroup('B1103')
  .addGroup('B431')
  .svgCode;
```

Handle methods return the handle, so you can chain further handle operations:

```js
builder.group(0)
  .setOptions({ color: 'blue' })
  .addGlyph('B291');
```

Handle chains stay on the handle. To access builder properties after handle mutations, use a separate statement:

```js
builder.group(0).addGlyph('B291');
builder.svgCode; // back on the builder
```

Note: `remove()` returns `undefined` and cannot be chained.

## Combining and Splitting Builders

### Merging Two Builders

Combine saved texts into one builder. The receiving builder's global
options apply to everything:

```js
const morning = new BlissSVGBuilder('[color=red]||B313/B1103');
const afternoon = new BlissSVGBuilder('[color=blue]||B431//B291');

morning.merge(afternoon);
// morning now contains all words, styled with color=red
// afternoon is unchanged
```

### Splitting a Builder

Split a builder at a word boundary. Both halves keep the same global
options:

```js
const text = new BlissSVGBuilder('[color=red]||B313//B431//B291');
const page2 = text.splitAt(2);

// text: B313, B431 (color=red)
// page2: B291 (color=red)
```

## Snapshots vs Live Handles

The builder offers two ways to inspect the tree:

| | `snapshot()` | `group()` / `glyph()` / `part()` |
|---|---|---|
| Type | Frozen tree | Live `ElementHandle` |
| Mutates? | No | Yes |
| Survives rebuilds? | Snapshot is isolated | Handle stays live across mutations |
| Dimensions? | Via properties on each node | Via `.x`, `.y`, `.width`, `.height`, `.bounds`, `.measure()` |
| Use for | Reading, diffing, serialization | Modifying content, measuring elements |

Handles stay live across mutations to other parts of the tree. A handle
throws only when its own node has been removed (similar to DOM references).

Snapshots are frozen and unaffected by later mutations:

```js
const snap = builder.snapshot();
builder.glyph(0).remove();
snap.children; // still has the original structure
```

## Options

All mutation methods that accept a code string also accept an options parameter. Pass flat options to apply them as overrides:

```js
builder.addGroup('B431', { color: 'red' });
builder.glyph(0).replace('B313', { color: 'green' });
builder.glyph(0).setOptions({ color: 'red', strokeWidth: 0.6 });
```

### Defaults and Overrides

When you need separate defaults and overrides, use the structured format with the same precedence as the [constructor](/handbook/syntax-options/programmatic-options):

```js
builder.addGroup('[color=red]B431', {
  defaults: { strokeWidth: 0.6 },  // applied if not set in DSL
  overrides: { fill: 'blue' }       // always applied
});
```

Precedence: `defaults` → DSL string → `overrides`, at the level the method adds: a word for `addGroup`, a character for `addGlyph`, a part for `addPart`. A bracket deeper in the code string still wins where it is: `addGroup('[color=blue]B431', { overrides: { color: 'red' } })` draws blue, since that bracket belongs to the character, while `addGroup('[color=blue]|B431', ...)` draws red.

Flat options `{ color: 'red' }` are equivalent to `{ overrides: { color: 'red' } }`. The structured format is only needed when you want to set defaults that the DSL string can override.
