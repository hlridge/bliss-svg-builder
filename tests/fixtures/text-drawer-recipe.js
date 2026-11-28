// A text drawer for BlissSVGBuilder.setTextDrawer, made from a font that
// fontkit has opened: fontkit.openSync(file) in Node, fontkit.create(bytes)
// in a browser.

const COMMANDS = { moveTo: 'M', lineTo: 'L', quadraticCurveTo: 'Q', bezierCurveTo: 'C', closePath: 'Z' };

export const textDrawerFrom = (font) => (text, size) => {
  const scale = size / font.unitsPerEm;
  const run = font.layout(text);
  // Glyph 0 is the font's "no such letter": it cannot draw this text.
  if (run.glyphs.some((glyph) => glyph.id === 0)) return null;
  let x = 0;
  let path = '';
  run.glyphs.forEach((glyph, index) => {
    const { xAdvance, xOffset, yOffset } = run.positions[index];
    for (const { command, args } of glyph.path.commands) {
      // A font's y grows upward, a picture's downward.
      const numbers = args.map((value, at) => (at % 2 === 0 ? x + xOffset + value : -(yOffset + value)) * scale);
      path += COMMANDS[command] + numbers.map((number) => number.toFixed(4)).join(' ');
    }
    x += xAdvance;
  });
  return { path, advance: x * scale };
};
