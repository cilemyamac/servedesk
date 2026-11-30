import { describe, expect, it } from 'vitest';
import { equalSplit, itemsAmount, round2 } from './money';
import { OrderItem } from './models';

const item = (unitPrice: number, isComplimentary = false) => ({ unitPrice, isComplimentary } as OrderItem);

describe('money (mirrors backend OrderMath)', () => {
  it('equal split always adds back up to the amount', () => {
    expect(equalSplit(100, 3)).toEqual([33.34, 33.33, 33.33]);
    expect(round2(equalSplit(810, 7).reduce((a, b) => a + b, 0))).toBe(810);
    expect(equalSplit(10, 0)).toEqual([]);
  });

  it('item split spreads the order discount proportionally', () => {
    // subtotal 680, 10% off => 612; one latte (130) pays 117
    expect(itemsAmount([{ item: item(130), quantity: 1 }], 680, 612)).toBe(117);
  });

  it('complimentary lines cost nothing', () => {
    expect(itemsAmount([{ item: item(80, true), quantity: 2 }], 100, 100)).toBe(0);
  });
});
