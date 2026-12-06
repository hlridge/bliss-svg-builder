/** 
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { alphabetData } from "../external-font-data/liberation-sans-svg-path-data.js";
import { TEXT_BOX_TOP, TEXT_BASELINE, TEXT_EM_SIZE, TEXT_DESCENT_SHARE, LETTER_OUTLINE_LIFT, descendsBelowTextBaseline } from "./bliss-constants.js";
import { builtInLetterShapeOf, layoutTextRun, textRunPaths, textRunDeviceText } from "./bliss-text-run.js";

/**
 * Checks if a character has hardcoded path data available.
 *
 * @param {string} char - The character to check.
 * @return {boolean} True if path data exists, false if text fallback would be used.
 */
export function hasPathData(char) {
  return !!alphabetData[`X${char}`];
}

/**
 * The glyph of a run of X letters of which some letter has no outline among
 * the X letters: one character, drawn as an inline text of the same letters
 * is (see createTextShape), so by the built-in letter shapes where they
 * cover the run, else by the app's text drawer, else by the device's own
 * font, else letter by letter with a box for what nothing draws.
 *
 * @param {string} str - The letters of the run.
 * @param {object} [env] - What can draw a letter with no built-in shape; see
 *   layoutTextRun. Left out where only what the glyph is, not how it is
 *   drawn, is asked for.
 * @param {number} [letterSpace] - The letter spacing of the document; see
 *   layoutTextRun.
 * @return {object} A glyph object compatible with createExternalGlyph.
 */
export function createTextFallbackGlyph(str, env, letterSpace) {
  return {
    ...createTextShape(str, env, letterSpace),
    isExternalGlyph: true,
    // Single-char fallback IS a single glyph: `char` + `glyphCode`,
    // parallel to single X-codes.
    // Multi-char fallback is a composite carrying multiple chars: no
    // `char`, no `glyphCode`, but a `codeName` (alias-style identifier).
    ...(str.length === 1
      ? { char: str, glyphCode: `XTXT_${str}` }
      : { codeName: `XTXT_${str}` }),
  };
}

/**
 * Create an invisible zero-sized anchor element with zero width and height.
 * Used to prevent normalization when explicit positioning is needed.
 * @returns {Object} - An object with a getPath method, width, and height properties.
 */
export function createZeroSizedAnchor() {
  return {
    getPath: () => '',
    width: 0,
    height: 0,
  };
}

/**
 * Create an invisible space glyph.
 * Width is 0 (invisible). advanceWidth controls cursor movement.
 * @param {number} advanceWidth - Default advance width (may be overridden by BlissSVGBuilder based on options)
 * @returns {Object} - An object with getPath, width, height, and advanceWidth.
 */
export function createSpace(advanceWidth) {
  return {
    getPath: () => '',
    width: 0,
    height: 0,
    advanceWidth,
  };
}

/**
 * Create a circle object with a specified radius.
 * @param {number} radius - The radius of the circle.
 * @returns {Object} - An object with a getPath method, width, and height properties.
 */
export function createCircle(radius) {
  const initialX = 0;
  const initialY = radius;

  return {
    getPath: (x, y) => {
      const startX = initialX + x;
      const startY = initialY + y;
      return `M${startX},${startY}a${radius},${radius} 0 1,1 ${radius * 2},0a${radius},${radius} 0 1,1 ${-radius * 2},0`;
    },
    width: radius * 2,
    height: radius * 2,
  };
}

/**
 * Create a half circle object with a specified radius and radial direction.
 * @param {number} radius - The radius of the half circle.
 * @param {'N'|'S'|'W'|'E'} radialDirection - The direction of the half circle's arc.
 * @returns {Object} - An object with a getPath method, width, and height properties.
 */
export function createHalfCircle(radius, radialDirection) {
  const directionMapping = {
    'N': { initialX: 0, initialY: radius, endX: radius * 2, endY: 0, sweepFlag: 1, width: radius * 2, height: radius },
    'S': { initialX: 0, initialY: 0, endX: radius * 2, endY: 0, sweepFlag: 0, width: radius * 2, height: radius },
    'W': { initialX: radius, initialY: 0, endX: 0, endY: radius * 2, sweepFlag: 0, width: radius, height: radius * 2 },
    'E': { initialX: 0, initialY: 0, endX: 0, endY: radius * 2, sweepFlag: 1, width: radius, height: radius * 2 },
  };

  const { initialX, initialY, endX, endY, sweepFlag, width, height } = directionMapping[radialDirection];

  return {
    getPath: (x, y) => {
      const startX = initialX + x;
      const startY = initialY + y;
      return `M${startX},${startY}a${radius},${radius} 0 1,${sweepFlag} ${endX},${endY}`;
    },
    width,
    height,
  };
}

/**
 * Create a quarter circle object with a specified radius and radial direction.
 * @param {number} radius - The radius of the quarter circle.
 * @param {'NW'|'NE'|'SW'|'SE'} radialDirection - The direction of the quarter circle's arc.
 * @returns {Object} - An object with a getPath method, width, and height properties.
 */
export function createQuarterCircle(radius, radialDirection) {
  const directionMapping = {
    'NW': { initialX: 0, initialY: radius, endX: radius, endY: -radius, sweepFlag: 1 },
    'NE': { initialX: 0, initialY: 0, endX: radius, endY: radius, sweepFlag: 1 },
    'SW': { initialX: 0, initialY: 0, endX: radius, endY: radius, sweepFlag: 0 },
    'SE': { initialX: 0, initialY: radius, endX: radius, endY: -radius, sweepFlag: 0 },
  };

  const { initialX, initialY, endX, endY, sweepFlag } = directionMapping[radialDirection];

  return {
    getPath: (x, y) => {
      const startX = initialX + x;
      const startY = initialY + y;
      return `M${startX},${startY}a${radius},${radius} 0 0,${sweepFlag} ${endX},${endY}`;
    },
    width: radius,
    height: radius,
  };
}

/**
 * Create an open circle object with a specified radius and opening direction.
 * @param {number} radius - The radius of the open circle.
 * @param {'NW'|'NE'|'SW'|'SE'} openingDirection - The direction of the open circle's opening.
 * @returns {Object} - An object with a getPath method, width, and height properties.
 */
export function createOpenCircle(radius, openingDirection) {
  const directionMapping = {
    'NW': { initialX: radius, initialY: 0, endX: -radius, endY: radius, sweepFlag: 1 },
    'NE': { initialX: radius * 2, initialY: radius, endX: -radius, endY: -radius, sweepFlag: 1 },
    'SW': { initialX: 0, initialY: radius, endX: radius, endY: radius, sweepFlag: 1 },
    'SE': { initialX: radius, initialY: radius * 2, endX: radius, endY: -radius, sweepFlag: 1 },
  };

  const { initialX, initialY, endX, endY, sweepFlag } = directionMapping[openingDirection];

  return {
    getPath: (x, y) => {
      const startX = initialX + x;
      const startY = initialY + y;
      return `M${startX},${startY}a${radius},${radius} 0 1,${sweepFlag} ${endX},${endY}`;
    },
    width: radius * 2,
    height: radius * 2,
  };
}

/**
 * Create an wave object with a specified length and radial direction.
 * @param {number} length - The width (N/S) or height (W/E) of the wave.
 * @param {'N'|'S'|'W'|'E'} radialDirection - The direction of the leftmost (W/E) or uppermost (N/S) half-wave's arc.
 * @returns {Object} - An object with a getPath method, width, and height properties.
 */
export function createWave(length, radialDirection) {
  const radius = length * 5 / 8 / 2;

  const directionMapping = {
    'N': { initialX: 0, initialY: length / 8, endX: length / 2, endY: 0, firstSweepFlag: 1, secondSweepFlag: 0, width: length, height: length / 4 },
    'S': { initialX: 0, initialY: length / 8, endX: length / 2, endY: 0, firstSweepFlag: 0, secondSweepFlag: 1, width: length, height: length / 4 },
    'W': { initialX: length / 8, initialY: 0, endX: 0, endY: length / 2, firstSweepFlag: 0, secondSweepFlag: 1, width: length / 4, height: length },
    'E': { initialX: length / 8, initialY: 0, endX: 0, endY: length / 2, firstSweepFlag: 1, secondSweepFlag: 0, width: length / 4, height: length },
  };

  const { initialX, initialY, endX, endY, firstSweepFlag, secondSweepFlag, width, height } = directionMapping[radialDirection];

  return {
    getPath: (x, y) => {
      const startX = initialX + x;
      const startY = initialY + y;
      return `M${startX},${startY}a${radius},${radius} 0 0,${firstSweepFlag} ${endX},${endY}a${radius},${radius} 0 0,${secondSweepFlag} ${endX},${endY}`;
    },
    width,
    height,
  }
}

/**
 * Create an half-wave arc object with a specified length and radial direction.
 * @param {number} length - The width (N/S) or height (W/E) of the half-wave arc.
 * @param {'N'|'S'|'W'|'E'} radialDirection - The direction of the half-wave's arc.
 * @returns {Object} - An object with a getPath method, width, and height properties.
 */
export function createHalfWave(length, radialDirection) {
  const radius = length * 5 / 8;

  const directionMapping = {
    'N': { initialX: 0, initialY: length / 4, endX: length, endY: 0, sweepFlag: 1, width: length, height: length / 4 },
    'S': { initialX: 0, initialY: 0, endX: length, endY: 0, sweepFlag: 0, width: length, height: length / 4 },
    'W': { initialX: length / 4, initialY: 0, endX: 0, endY: length, sweepFlag: 0, width: length / 4, height: length },
    'E': { initialX: 0, initialY: 0, endX: 0, endY: length, sweepFlag: 1, width: length / 4, height: length },
  };

  const { initialX, initialY, endX, endY, sweepFlag, width, height } = directionMapping[radialDirection];

  return {
    getPath: (x, y) => {
      const startX = initialX + x;
      const startY = initialY + y;
      return `M${startX},${startY}a${radius},${radius} 0 0,${sweepFlag} ${endX},${endY}`;
    },
    width,
    height,
  };
}

/**
 * Create a horizontal quarter-wave arc object with a specified width and radial direction.
 * @param {number} width - The width of the quarter-wave arc.
 * @param {'NW'|'NE'|'SW'|'SE'} radialDirection - The direction of the quarter-wave's arc.
 * @returns {Object} - An object with a getPath method, width, and height properties.
 */
export function createHorizontalQuarterWave(width, radialDirection) {
  const radius = width * 5 / 4;

  const directionMapping = {
    'NW': { initialX: 0, initialY: width / 2, endX: width, endY: -width / 2, sweepFlag: 1 },
    'NE': { initialX: 0, initialY: 0, endX: width, endY: width / 2, sweepFlag: 1 },
    'SW': { initialX: 0, initialY: 0, endX: width, endY: width / 2, sweepFlag: 0 },
    'SE': { initialX: 0, initialY: width / 2, endX: width, endY: -width / 2, sweepFlag: 0 },
  };

  const { initialX, initialY, endX, endY, sweepFlag } = directionMapping[radialDirection];

  return {
    getPath: (x, y) => {
      const startX = initialX + x;
      const startY = initialY + y;
      return `M${startX},${startY}a${radius},${radius} 0 0,${sweepFlag} ${endX},${endY}`;
    },
    width,
    height: width / 2,
  };
}

/**
 * Create a vertical quarter-wave arc object with a specified height and radial direction.
 * @param {number} height - The height of the quarter-wave arc.
 * @param {'NW'|'NE'|'SW'|'SE'} radialDirection - The direction of the quarter-wave's arc.
 * @returns {Object} - An object with a getPath method, width, and height properties.
 */
export function createVerticalQuarterWave(height, radialDirection) {
  const radius = height * 5 / 4;

  const directionMapping = {
    'NW': { initialX: height / 2, initialY: 0, endX: -height / 2, endY: height, sweepFlag: 0 },
    'NE': { initialX: 0, initialY: 0, endX: height / 2, endY: height, sweepFlag: 1 },
    'SW': { initialX: 0, initialY: 0, endX: height / 2, endY: height, sweepFlag: 0 },
    'SE': { initialX: height / 2, initialY: 0, endX: -height / 2, endY: height, sweepFlag: 1 },
  };

  const { initialX, initialY, endX, endY, sweepFlag } = directionMapping[radialDirection];

  return {
    getPath: (x, y) => {
      const startX = initialX + x;
      const startY = initialY + y;
      return `M${startX},${startY}a${radius},${radius} 0 0,${sweepFlag} ${endX},${endY}`;
    },
    width: height / 2,
    height,
  };
}

/**
 * Create a vertical line object with a specified length.
 * @param {number} length - The length of the line.
 * @returns {Object} - An object with a getPath method, width, and height properties.
 */
export function createVerticalLine(length) {
  return {
    getPath: (x, y) => `M${x},${y}v${length}`,
    width: 0,
    height: length,
  };
}

/**
 * Create a horizontal line object with a specified length.
 * @param {number} length - The length of the line.
 * @returns {Object} - An object with a getPath method, width, and height properties.
 */
export function createHorizontalLine(length) {
  return {
    getPath: (x, y) => `M${x},${y}h${length}`,
    width: length,
    height: 0,
  };
}

/**
 * Create an ascending diagonal line object with a specified width and height.
 * @param {number} width - The horizontal length of the line.
 * @param {number} height - The vertical length of the line.
 * @returns {Object} - An object with a getPath method, width, and height properties.
 */
export function createAscendingDiagonalLine(width, height) {
  return {
    getPath: (x, y) => `M${x},${y + height}l${width},${-height}`,
    width,
    height,
  };
};

/**
 * Create a descending diagonal line object with a specified width and height.
 * @param {number} width - The horizontal length of the line.
 * @param {number} height - The vertical length of the line.
 * @returns {Object} - An object with a getPath method, width, and height properties.
 */
export function createDescendingDiagonalLine(width, height) {
  return {
    getPath: (x, y) => `M${x},${y}l${width},${height}`,
    width,
    height,
  };
};

/** 
 * Create a diagonal line between a circle and a corner of a square in a specified direction, for a square/circle with a specified width/height/diameter.
 * @param {number} size - The width/height/diameter of the circle/square.
 * @param {'NW'|'NE'|'SW'|'SE'} direction - The direction of the diagonal line.
 * @returns {Object} - An object with a getPath method, width, and height properties.
*/
export function createDiagonalLineOutsideCircle(size, direction) {
  const radius = size / 2;
  const lineWidth = radius * (1 - Math.SQRT1_2);
  const lineHeight = lineWidth;

  const directionMapping = {
    'NW': { initialX: 0, initialY: 0, endX: lineWidth, endY: lineHeight },
    'NE': { initialX: size - lineWidth, initialY: lineHeight, endX: lineWidth, endY: -lineHeight },
    'SW': { initialX: 0, initialY: size, endX: lineWidth, endY: -lineHeight },
    'SE': { initialX: size - lineWidth, initialY: size - lineHeight, endX: lineWidth, endY: lineHeight },
  };

  const { initialX, initialY, endX, endY } = directionMapping[direction];

  return {
    //x and y are in this case the coordinates of the square that the diagonal lines are related to. Also width and height relates to the square.
    getPath: (x, y) => {
      const startX = initialX + x;
      const startY = initialY + y;
      return `M${startX},${startY}l${endX},${endY}`;
    },
    width: size,
    height: size,
  };
}

/** 
 * Create an ascending diagonal line inside a circle with a specified radius.
 * @param {number} radius - The radius of the circle.
 * @returns {Object} - An object with a getPath method, width, and height properties.
*/
export function createAscendingDiagonalLineInsideCircle(radius) {
  const lineWidth = radius * 2 * Math.SQRT1_2;
  const lineHeight = lineWidth;

  return {
    //x and y are in this case the coordinates of the bounding box of the circle that the diagonal lines are related to. Also width and height relates to the square.
    getPath: (x, y) => {
      const startX = radius - lineWidth / 2 + x;
      const startY = radius + lineHeight / 2 + y;
      const endX = lineWidth;
      const endY = -lineHeight;
      return `M${startX},${startY}l${endX},${endY}`;
    },
    width: radius * 2,
    height: radius * 2,
  };
}

/** 
 * Create a descending diagonal line inside a circle with a specified radius.
 * @param {number} radius - The radius of the circle.
 * @returns {Object} - An object with a getPath method, width, and height properties.
*/
export function createDescendingDiagonalLineInsideCircle(radius) {
  const lineWidth = radius * 2 * Math.SQRT1_2;
  const lineHeight = lineWidth;

  return {
    //x and y are in this case the coordinates of the bounding box of the circle that the diagonal lines are related to. Also width and height relates to the square.
    getPath: (x, y) => {
      const startX = radius - lineWidth / 2 + x;
      const startY = radius - lineHeight / 2 + y;
      const endX = lineWidth;
      const endY = lineHeight;
      return `M${startX},${startY}l${endX},${endY}`;
    },
    width: radius * 2,
    height: radius * 2,
  };
}

/** 
 * Create a heart with a specified size.
 * @param {number} size - The size of the heart.
 * @returns {Object} - An object with a getPath method, width, and height properties.
*/
export function createHeart(size) {
  const radius = size / 4

  return {
    getPath: (x, y) => `M${x},${y + radius}a${radius},${radius} 0 1,1 ${radius * 2},0a${radius},${radius} 0 1,1 ${radius * 2},0q0,${size * 3 / 8} ${-(size / 2)},${size * 3 / 4}q${-(size / 2)},${-(size * 3 / 8)} ${-(size / 2)},${-(size * 3 / 4)}`,
    width: size,
    height: size,
  };
}

/** 
 * Create an ear with a specified height.
 * @param {number} height - The height of the ear.
 * @returns {Object} - An object with a getPath method, width, and height properties.
*/
export function createEar(height) {
  const radius = height / 4
  
  return {
    getPath: (x, y) => `M${x},${y + radius}a${radius},${radius} 0 1,1 ${radius * 2},0q0,${height * 3 / 8} ${-(height / 2)},${height * 3 / 4}`,
    width: height / 2,
    height,
  };
}

/** 
 * Create a dot.
 * @param {number} defaultBaseStrokeWidth - The default stroke width to use with returned functions. The stroke-width of a normal line in the SVG, used to derive other dimensions of the dot.
 * @param {number} defaultExtraDotWidth - The default extra dot width do use with returned functions. The outer diameter of the dot is the normal stroke-width + extra-dot-width.
 * @returns {Object} - An object with a getDotData method, getDotSVGString method, width, and height properties.
*/
export function createDot(defaultBaseStrokeWidth = 0.5, defaultExtraDotWidth = 0.333) {
  const dot = {
    /**
     * Create an object with SVG string parts closePath, openPath, dotPath and openPath
     * so that joining these can be used along with other shapes' getPath functions,
     * based on specified strokeWidth and extraDotWidth.
     * @param {number} x - The x-coordinate of the dot's position.
     * @param {number} y - The y-coordinate of the dot's position.
     * @param {number} baseStrokeWidth - The stroke-width of a normal line in the SVG, used to derive other dimensions of the dot.
     * @param {number} extraDotWidth - A dot's outer diameter is the normal line stroke-width + extraDotWidth.
     * @param {number} [settings.dotWidth] - Optional absolute rendered diameter; when set, overrides baseStrokeWidth/extraDotWidth (ink stroke-width = dotWidth/2).
     * @param {number} [settings.outline] - Added to the dot's stroke-width alone (an ink area's), so its outer diameter grows by exactly that much around the same circle.
     * @returns {Object} - An object with closePath, openPath, dotPath and openPath properties.
     */
    getDotData: (x, y, settings = { baseStrokeWidth: defaultBaseStrokeWidth, extraDotWidth: defaultExtraDotWidth }) => {
      const dotStrokeWidth = settings.dotWidth !== undefined
        ? settings.dotWidth / 2
        : (settings.baseStrokeWidth + settings.extraDotWidth) / 2;
      const dotStrokeRadius = dotStrokeWidth / 2;
      const outline = settings.outline ?? 0;
      return {
        closePath: `"/>`,
        openWrapper: `<g stroke-width="${dotStrokeWidth + outline}">`,
        openDotPath: `<path d="`,
        dotPath: `M${x - dotStrokeRadius},${y}a${dotStrokeRadius},${dotStrokeRadius} 0 1,1 ${dotStrokeRadius * 2},0a${dotStrokeRadius},${dotStrokeRadius} 0 1,1 ${-dotStrokeRadius * 2},0`,
        closeDotPath: `"/>`,
        closeWrapper: `</g>`,
        openPath: `<path d="`
      };
    },
    width: 0,
    height: 0,
  };

  /**
   * Create an SVG string with the components closePath, openDotPath, dotPath and openPath
   * so that joining these can be used along with other shapes' getPath functions,
   * based on specified baseStrokeWidth and extraDotWidth.
   * @param {number} x - The x-coordinate of the dot's position.
   * @param {number} y - The y-coordinate of the dot's position.
   * @param {number} baseStrokeWidth - The stroke-width of a normal line in the SVG, used to derive other dimensions of the dot.
   * @param {number} extraDotWidth - A dot's outer diameter is the normal line stroke-width + extraDotWidth.
   * @returns {Object} - An object with closePath, openPath, dotPath and openPath properties.
   */
  dot.getPath = (x, y, settings = { baseStrokeWidth: defaultBaseStrokeWidth, extraDotWidth: defaultExtraDotWidth }) => {
    const { closePath, openWrapper, openDotPath, dotPath, closeDotPath, closeWrapper, openPath } = dot.getDotData(x, y, settings);
    return `${closePath}${openWrapper}${openDotPath}${dotPath}${closeDotPath}${closeWrapper}${openPath}`;
  };

  return dot;
}

/** 
 * Create a comma.
 * @param {number} defaultBaseStrokeWidth - The default stroke width to use with returned functions. The stroke-width of a normal line in the SVG, used to derive other dimensions of the comma.
 * @param {number} defaultExtraDotWidth - The default extra dot width to use with returned functions. The outer diameter of the dot (which the comma is partly made of) is the normal stroke-width + the extra dot width.
 * @returns {Object} - An object with a getCommaData method, getCommaSVGString method, width, and height properties.
*/
export function createComma(defaultBaseStrokeWidth = 0.5, defaultExtraDotWidth = 0.333) {
  const comma = {
    /**
     * Create an object with SVG string parts closePath, openDotPath, dotPath, openCommaPath, commaPath and openPath so that joining these can be used along with other shapes' getPath functions, based on specified strokeWidth and extraDotWidth.
     * @param {number} x - The x-coordinate of the dot's position.
     * @param {number} y - The y-coordinate of the dot's position.
     * @param {number} baseStrokeWidth - The stroke-width of a normal line in the SVG, used to derive other dimensions of the comma.
     * @param {number} extraDotWidth - A dot's outer diameter is the normal line stroke-width + extraDotWidth.
     * @param {number} [settings.dotWidth] - Optional absolute rendered dot diameter; when set, overrides baseStrokeWidth/extraDotWidth (ink stroke-width = dotWidth/2). The comma tail scales off it too.
     * @param {number} [settings.outline] - Added to the dot's and the tail's stroke-widths alone (an ink area's): the tail's curve still scales off the dot's own width, so the comma keeps its shape.
     * @returns {Object} - An object with closePath, openDotPath, dotPath, commaPath and openPath properties.
     */
    getCommaData: (x, y, settings = { baseStrokeWidth: defaultBaseStrokeWidth, extraDotWidth: defaultExtraDotWidth }) => {
      const dotStrokeWidth = settings.dotWidth !== undefined
        ? settings.dotWidth / 2
        : (settings.baseStrokeWidth + settings.extraDotWidth) / 2;
      const dotStrokeRadius = dotStrokeWidth / 2;
      const commaStrokeWidth = dotStrokeWidth * 2 / 3;
      const outline = settings.outline ?? 0;
      const commaStartX = commaStrokeWidth + x;
      const commaStartY = y;
      const commaEndX = commaStrokeWidth * -2;
      const commaEndY = commaStrokeWidth * 4;
      const commaQX = commaStrokeWidth / 4
      const commaQY = commaStrokeWidth * 2.5;
      return {
        closePath: `"/>`,
        openDotWrapper: `<g stroke-width="${dotStrokeWidth + outline}">`,
        openDotPath: `<path d="`,
        dotPath: `M${x - dotStrokeRadius},${y}a${dotStrokeRadius},${dotStrokeRadius} 0 1,1 ${dotStrokeRadius * 2},0a${dotStrokeRadius},${dotStrokeRadius} 0 1,1 ${-dotStrokeRadius * 2},0`,
        closeDotPath: `"/>`,
        closeDotWrapper: `</g>`,
        openCommaWrapper: `<g stroke-width="${commaStrokeWidth + outline}">`,
        openCommaPath: `<path d="`,
        commaPath: `M${commaStartX},${commaStartY}q${commaQX},${commaQY} ${commaEndX},${commaEndY}`,
        closeCommaPath: `"/>`,
        closeCommaWrapper: `</g>`,
        openPath: `<path d="`
      };
    },
    width: 0,
    height: (defaultBaseStrokeWidth + defaultExtraDotWidth) * 4 / 3,
  };

  /**
   * Create an SVG string with the components closePath, openDotPath, dotPath, openCommaPath, commaPath and openPath
   * so that joining these can be used along with other elements' getPath functions,
   * based on specified baseStrokeWidth and extraDotWidth.
   * @param {number} x - The x-coordinate of the dot's position.
   * @param {number} y - The y-coordinate of the dot's position.
   * @param {number} baseStrokeWidth - The stroke-width of a normal line in the SVG, used to derive other dimensions of the comma.
   * @param {number} extraDotWidth - A dot's outer diameter is the normal line stroke-width + extraDotWidth.
   * @returns {Object} - An object with closePath, openDotPath, dotPath, openCommaPath, commaPath and openPath properties.
   */
  comma.getPath = (x, y, settings = { baseStrokeWidth: defaultBaseStrokeWidth, extraDotWidth: defaultExtraDotWidth }) => {
    const { closePath, openDotWrapper, openDotPath, dotPath, closeDotPath, closeDotWrapper, openCommaWrapper, openCommaPath, commaPath, closeCommaPath, closeCommaWrapper, openPath } = comma.getCommaData(x, y, settings);
    return `${closePath}${openDotWrapper}${openDotPath}${dotPath}${closeDotPath}${closeDotWrapper}${openCommaWrapper}${openCommaPath}${commaPath}${closeCommaPath}${closeCommaWrapper}${openPath}`;
  };

  return comma;
}

/**
 * Create a fiber with a specified height.
 * @param {number} height - The height of the fiber.
 * @returns {Object} - An object with a getPath method, width, and height properties.
 */
export function createFiber(height) {
  const radius = height * 5 / 8;
  const initialX = 0;
  const initialY = height;
  const midX = height / 4;
  const midY = -height / 2;
  const endX = height / 4;
  const endY = -height / 2;

  return {
    getPath: (x, y) => {
      const startX = initialX + x;
      const startY = initialY + y;
      return `M${startX},${startY}a${radius},${radius} 0 0,1 ${midX},${midY}a${radius},${radius} 0 0,0 ${endX},${endY}`;
    },
    width: height / 2,
    height,
  };
}

/**
 * Creates an external glyph object for the given rendered character. Its
 * getPath takes the `color` the letter is filled in and an `outline`: with
 * none the letter is filled only (`stroke="none"`); with one (an ink area's)
 * it is stroked at that width too, in the stroke its group sets.
 *
 * @param {string} char - The rendered character (e.g. "a" from input code "Xa").
 * @return {object} An object with getPath, width, kerningRules, char, glyphCode, isExternalGlyph properties.
 */
export function createExternalGlyph(char) {
  return letterGlyphOf(alphabetData[`X${char}`]);
}

// The glyph of one built-in letter, made from its shape data: the one writer
// of a letter, whichever table holds the shape and however the letter was
// written.
function letterGlyphOf(aObj) {
  const adjustX = -aObj.leftSideBearing;
  const adjustY = -LETTER_OUTLINE_LIFT;
  const closePath = `"/>`;
  const glyphPath = aObj?.getPath() || "";
  const openPath = `<path d="`;

  const round = (num) => parseFloat(num.toFixed(4));

  // aObj.height is the y of the outline's lowest point, not a height. A letter
  // that does not descend reports the baseline as its bottom, so every such
  // letter is cropped at the same line whatever its own overshoot.
  const approxMinY = TEXT_BOX_TOP;
  const maxY = descendsBelowTextBaseline(aObj.height) ? aObj.height : TEXT_BASELINE;

  return {
    getPath: (x, y, options = {}) => {
      // A letter with no ink (a space) writes nothing, and the path of lines
      // around it runs on.
      if (glyphPath === '') return '';
      // Transform all M coordinates directly (paths use relative commands after M)
      const transformedPath = glyphPath.replace(
        /M(-?\d+\.?\d*),(-?\d+\.?\d*)/g,
        (_, mx, my) => `M${round(parseFloat(mx) + x + adjustX)},${round(parseFloat(my) + y + adjustY)}`
      );
      const fill = options.color || "#000000";
      const stroke = options.outline ? `stroke-width="${options.outline}"` : 'stroke="none"';
      const openGlyphPath = `<path ${stroke} fill="${fill}" d="`;
      return `${closePath}${openGlyphPath}${transformedPath}${closePath}${openPath}`;
    },
    width: aObj.width || 0,
    y: approxMinY,
    height: maxY - approxMinY,
    // Indicates that this "shape" is an external, non-Bliss glyph.
    isExternalGlyph: true,
    // The rendered character.
    char: aObj.char,
    // Single external glyph identifier (parallel to B-codes' glyphCode).
    glyphCode: `X${aObj.char}`,
    // The kerning rules for the glyph
    kerningRules: {...aObj.kerningRules}
  }
}

/**
 * The shape of an inline text: the whole run as one shape, at the size of the
 * built-in letters.
 *
 * Its box is the run's (see layoutTextRun). A run of built-in letters
 * stands by the font's width of the run less one cut at each end, as the
 * same letters written as X letters do, so its ink may reach out of its box
 * or stop short of it. Any other run stands by its ink: x runs from 0 at the
 * first ink to the last, so a neighbour stands a character gap from what is
 * seen. Its top is the letters' top. Its bottom is the earthline, or one
 * descender line for any run with a letter that descends, whichever letter:
 * the same text then takes the same room whatever draws it.
 *
 * Letters are filled in the colour, as X letters are, also where the
 * device's own font draws them as a text element. A box that stands for a
 * letter nothing can draw is a line like any Bliss line, so it follows the
 * colour and the line width, and is never filled.
 *
 * @param {string} text - The text as written.
 * @param {object} [env] - What can draw a letter with no built-in shape; see
 *   layoutTextRun.
 * @param {number} [letterSpace] - The letter spacing of the document; see
 *   layoutTextRun.
 * @return {object} What a part needs to be drawn: getPath, width, y, height.
 */
export function createTextShape(text, env, letterSpace) {
  // One built-in letter is drawn by the writer of a letter, so a letter
  // character is the same picture however it was written.
  const letterShape = builtInLetterShapeOf(text);
  if (letterShape !== null) return letterGlyphOf(letterShape);

  const layout = layoutTextRun(text, TEXT_EM_SIZE, env, letterSpace);
  const bottom = layout.descends
    ? Math.round((TEXT_BASELINE + TEXT_DESCENT_SHARE * TEXT_EM_SIZE) * 100) / 100
    : TEXT_BASELINE;

  return {
    getPath: (x, y, options = {}) => {
      const left = x - layout.box.left;
      const baseline = y + TEXT_BASELINE;
      const { letters: letterPath, boxes: boxPath } = textRunPaths(layout, left, baseline);
      const fill = options.color || "#000000";
      const deviceText = textRunDeviceText(layout, left, baseline, { fill, outline: options.outline });
      if (letterPath === '' && deviceText === '') return boxPath;

      const stroke = options.outline ? `stroke-width="${options.outline}"` : 'stroke="none"';
      const filled = letterPath === '' ? '' : `<path ${stroke} fill="${fill}" d="${letterPath}"/>`;
      // Closes the path of lines this shape is written into, writes the
      // letters as a path of their own or as a text of the device's font,
      // and opens a path of lines again for the boxes and for whatever
      // follows.
      return `"/>${filled}${deviceText}<path d="${boxPath}`;
    },
    width: layout.box.right - layout.box.left,
    y: TEXT_BOX_TOP,
    height: bottom - TEXT_BOX_TOP,
  };
}
