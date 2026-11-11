// The two numeric rules every measurer and renderer must share.

/** The rounding rule, in one place. Widths are byte-stable across engines
 *  because:
 *  1. integer font units are summed within a run (exact everywhere);
 *  2. each run is converted once, `units * size / upem` (one multiply and one
 *     divide, correctly rounded in IEEE 754; JavaScript has no fused
 *     multiply-add, so every engine gets the same double);
 *  3. runs are added left to right, then rounded here to 0.01 px;
 *  4. line fitting compares rounded widths with `<=` against the rounded
 *     limit;
 *  5. widths are serialised with `Number.prototype.toString` or `toFixed(2)`,
 *     both fully specified. */
export function roundPx(px: number): number {
  return Math.round(px * 100) / 100;
}

/** CSS Fonts 4 weight matching over the weights that exist, so 550 lands on
 *  600 and 650 on 700, as a browser does with static fonts. */
export function snapWeight(want: number, have: readonly number[]): number {
  if (have.includes(want)) return want;
  const up = have.filter(w => w > want).sort((a, b) => a - b);
  const down = have.filter(w => w < want).sort((a, b) => b - a);
  if (want >= 400 && want <= 500)
    return up.find(w => w <= 500) ?? down[0] ?? up[0] ?? want;
  return (want < 400 ? (down[0] ?? up[0]) : (up[0] ?? down[0])) ?? want;
}
