import { describe, expect, it } from 'vitest';
import { prunedBends } from './bends';
import type { Rect } from './types';

const box = (x: number, y: number, w = 100, h = 60): Rect => ({ x, y, w, h });

/* A line from A (0..100, 0..60) to B (300..400, 200..260) bent as a Z:
   out of A's right side to x 200, down to y 230, across into B. */
const Z = [
  { x: 200, y: 30 },
  { x: 200, y: 230 },
];
const B_MID = { x: 350, y: 230 };
const A = box(0, 0);

describe('prunedBends', () => {
  it('keeps every bend while the moved end stays short of them', () => {
    expect(prunedBends(Z, { was: A, now: box(20, 15) }, B_MID)).toBe(0);
    expect(prunedBends(Z, { was: A, now: box(-200, -100) }, B_MID)).toBe(0);
  });

  it('drops bends the line would turn back at, going right', () => {
    // A past x 200: out to the bend, back across to B.
    expect(prunedBends(Z, { was: A, now: box(250, 0) }, B_MID)).toBe(2);
  });

  it('drops bends the line would turn back at, going left', () => {
    // The mirror: A on the right, bent out of its left side.
    const bends = [
      { x: 200, y: 30 },
      { x: 200, y: 230 },
    ];
    const was = box(300, 0);
    const far = { x: 50, y: 230 };
    expect(prunedBends(bends, { was, now: box(320, 10) }, far)).toBe(0);
    expect(prunedBends(bends, { was, now: box(50, 0) }, far)).toBe(2);
  });

  it('drops bends the line would turn back at, going up and down', () => {
    // Out of A's bottom down to y 150, across, and down into B.
    const bends = [
      { x: 50, y: 150 },
      { x: 350, y: 150 },
    ];
    expect(prunedBends(bends, { was: A, now: box(0, 30) }, B_MID)).toBe(0);
    expect(prunedBends(bends, { was: A, now: box(0, 180) }, B_MID)).toBe(2);
    // Coming from below: the same line read from B's end, B moved above.
    const up = bends.slice().reverse();
    const wasB = box(300, 200);
    const far = { x: 50, y: 30 };
    expect(prunedBends(up, { was: wasB, now: box(300, 40) }, far)).toBe(2);
  });

  it('drops a bend the moved box covers, with the clearance round it', () => {
    const bends = [
      { x: 150, y: 30 },
      { x: 150, y: 230 },
    ];
    // A grown to x 140: the first bend is within the clearance of 12.
    expect(prunedBends(bends, { was: A, now: box(0, 0, 140) }, B_MID)).toBe(1);
    expect(prunedBends(bends, { was: A, now: box(0, 0, 120) }, B_MID)).toBe(0);
  });

  it('stops at the first bend that is kept', () => {
    // A moved down past the first two bends' row; the third, where the line
    // already turned back up into B, is kept, and so is the last.
    const bends = [
      { x: 50, y: 100 },
      { x: 250, y: 100 },
      { x: 250, y: 400 },
      { x: 350, y: 400 },
    ];
    const far = { x: 350, y: 230 };
    expect(prunedBends(bends, { was: A, now: box(0, 150) }, far)).toBe(2);
  });

  it('keeps a shape the person drew that already turned back', () => {
    // An arch over: up from A, across, and down into B; the up and down
    // were there before the move, so a move that keeps them changes
    // nothing.
    const arch = [
      { x: 50, y: -100 },
      { x: 350, y: -100 },
    ];
    expect(prunedBends(arch, { was: A, now: box(10, 20) }, B_MID)).toBe(0);
  });

  it('drops a bend behind the side the end is held to', () => {
    // Held to A's right side: a bend now on its left is behind it.
    const bends = [
      { x: 200, y: 30 },
      { x: 200, y: 230 },
    ];
    const end = { was: A, now: box(150, 0), side: 'right' as const };
    expect(prunedBends(bends, end, B_MID)).toBe(2);
    const free = { was: A, now: box(150, 0) };
    // Free to pick a side, the first bend is beside A and the line goes on
    // down and across; only the turn back at the first matters.
    expect(prunedBends(bends, free, B_MID)).toBe(1);
  });
});
