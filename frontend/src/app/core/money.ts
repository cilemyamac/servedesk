import { OrderItem } from './models';

// Client-side copies of the rules in backend Domain/OrderMath.cs, used only for previews.
// The server always recalculates and its figure is the one that is charged.

export const round2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;

export function itemsAmount(selection: { item: OrderItem; quantity: number }[], subtotal: number, total: number): number {
  if (subtotal <= 0) return 0;
  const raw = selection.filter(s => !s.item.isComplimentary).reduce((sum, s) => sum + s.item.unitPrice * s.quantity, 0);
  return round2((raw * total) / subtotal);
}

/** 100 / 3 => [33.34, 33.33, 33.33]; the shares always add up to the amount. */
export function equalSplit(amount: number, people: number): number[] {
  if (people < 1) return [];
  const cents = Math.round(amount * 100);
  const share = Math.floor(cents / people);
  const extra = cents % people;
  return Array.from({ length: people }, (_, i) => (share + (i < extra ? 1 : 0)) / 100);
}
