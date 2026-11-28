import type { Vec2 } from '../geometry/types';
import type { Sheet } from '../layout';

/**
 * Minimal DXF R12 (AC1009): one closed POLYLINE per contour, units mm.
 * R12 is the most widely readable flavour (LightBurn, RDWorks, Inkscape, Fusion, LibreCAD).
 */
export function sheetDxf(sheet: Sheet): string {
  const out: string[] = [];
  const g = (code: number, value: string | number) => out.push(String(code), String(value));

  g(0, 'SECTION'); g(2, 'HEADER');
  g(9, '$ACADVER'); g(1, 'AC1009');
  g(9, '$INSUNITS'); g(70, 4);
  g(0, 'ENDSEC');

  g(0, 'SECTION'); g(2, 'ENTITIES');
  const poly = (pts: Vec2[], layer: string) => {
    g(0, 'POLYLINE'); g(8, layer); g(66, 1); g(70, 1);
    g(10, 0); g(20, 0); g(30, 0);
    for (const [x, y] of pts) {
      g(0, 'VERTEX'); g(8, layer);
      g(10, x.toFixed(4)); g(20, y.toFixed(4)); g(30, 0);
    }
    g(0, 'SEQEND'); g(8, layer);
  };
  for (const p of sheet.parts) for (const h of p.holes) poly(h, 'INNER');
  for (const p of sheet.parts) poly(p.outline, 'OUTER');
  g(0, 'ENDSEC');
  g(0, 'EOF');
  return out.join('\r\n');
}
