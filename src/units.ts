/** Display units. Everything is stored and computed in millimetres; these only change what's shown. */
export type Unit = 'mm' | 'cm' | 'in' | 'ft';

export const UNIT_MM: Record<Unit, number> = { mm: 1, cm: 10, in: 25.4, ft: 304.8 };
const DECIMALS: Record<Unit, number> = { mm: 2, cm: 2, in: 3, ft: 3 };

export const toUnit = (mm: number, u: Unit) => mm / UNIT_MM[u];
export const fromUnit = (v: number, u: Unit) => v * UNIT_MM[u];

/** Round for display, dropping trailing zeros. */
export const roundIn = (mm: number, u: Unit) => +toUnit(mm, u).toFixed(DECIMALS[u]);

/** "12.5 mm", "1.25 cm", "0.492 in", "1.969 ft". */
export const fmt = (mm: number, u: Unit) => `${roundIn(mm, u)} ${u}`;
