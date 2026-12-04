import type { Vec2 } from '../geometry/types';
import type { Sheet } from '../layout';

const f = (n: number) => (Math.round(n * 1000) / 1000).toString();

/** Sheet coords are y-up; SVG is y-down, so flip against the sheet height. */
function pathD(poly: Vec2[], H: number): string {
  return 'M' + poly.map(([x, y]) => `${f(x)},${f(H - y)}`).join('L') + 'Z';
}

/**
 * Cut-ready SVG in millimetres. Inner cuts (holes) are grouped first so laser software that
 * follows document order cuts them before the part outline drops free.
 */
export function sheetSvg(sheet: Sheet): string {
  const { w, h } = sheet;
  const holes = sheet.parts.flatMap((p) => p.holes.map((hl) => `<path d="${pathD(hl, h)}"/>`));
  const outs = sheet.parts.map((p) => `<path d="${pathD(p.outline, h)}"/>`);
  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg" width="${f(w)}mm" height="${f(h)}mm" viewBox="0 0 ${f(w)} ${f(h)}">`,
    `<g fill="none" stroke="#ff0000" stroke-width="0.1">`,
    `<g id="inner-cuts">${holes.join('')}</g>`,
    `<g id="outer-cuts">${outs.join('')}</g>`,
    `</g></svg>`,
  ].join('\n');
}
