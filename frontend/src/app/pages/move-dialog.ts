import { Component, computed, inject, signal } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { Api } from '../core/api';
import { FloorArea, Order } from '../core/models';

@Component({
  selector: 'app-move-dialog',
  template: `
    <div class="dialog">
      <div class="dialog-head">
        <h2>{{ order.tableName }} · Masa taşı</h2>
        <button class="btn ghost icon-only" (click)="ref.close()"><span class="icon">close</span></button>
      </div>

      <div class="segmented full">
        <button [class.on]="whole()" (click)="whole.set(true)"><span class="icon">table_restaurant</span> Tüm masa</button>
        <button [class.on]="!whole()" (click)="whole.set(false)"><span class="icon">checklist</span> Seçili ürünler</button>
      </div>

      <div class="dialog-body">
        @if (!whole()) {
          <div class="items">
            @for (i of movable; track i.id) {
              <div class="item" [class.picked]="picked()[i.id]">
                <b class="grow">{{ i.productName }}</b>
                <button class="btn sm icon-only" (click)="pick(i.id, -1, i.movable)" [disabled]="!picked()[i.id]"><span class="icon">remove</span></button>
                <span class="num count">{{ picked()[i.id] || 0 }} / {{ i.movable }}</span>
                <button class="btn sm icon-only" (click)="pick(i.id, 1, i.movable)" [disabled]="(picked()[i.id] || 0) >= i.movable"><span class="icon">add</span></button>
              </div>
            }
          </div>
        } @else {
          <small class="muted">Dolu bir masa seçerseniz iki adisyon birleştirilir.</small>
        }

        <h3>Hedef masa</h3>
        @for (a of areas(); track a.id) {
          <div class="area muted">{{ a.name }}</div>
          <div class="tables">
            @for (t of a.tables; track t.id) {
              @if (t.id !== order.tableId) {
                <button class="btn" [class.active]="target() === t.id" [class.busy]="t.orderId" (click)="target.set(t.id)">
                  {{ t.name }} @if (t.orderId) { <span class="icon dot">circle</span> }
                </button>
              }
            }
          </div>
        }
      </div>

      <div class="dialog-actions">
        <button class="btn" (click)="ref.close()">Vazgeç</button>
        <button class="btn primary" (click)="submit()" [disabled]="busy() || !target() || (!whole() && !hasPick())">
          <span class="icon">move_down</span> Taşı
        </button>
      </div>
    </div>
  `,
  styles: `
    .segmented.full { display: flex; }
    .segmented.full button { flex: 1; display: inline-flex; align-items: center; justify-content: center; gap: 6px; }
    .items { display: flex; flex-direction: column; gap: 6px; }
    .item { display: flex; align-items: center; gap: 8px; padding: 8px 10px; border-radius: 10px; background: var(--surface-2); border: 1px solid transparent; }
    .item.picked { border-color: var(--accent); background: var(--accent-soft); }
    .count { min-width: 44px; text-align: center; font-weight: 700; }
    .area { font-size: 12px; text-transform: uppercase; letter-spacing: 0.06em; }
    .tables { display: grid; grid-template-columns: repeat(auto-fill, minmax(78px, 1fr)); gap: 8px; }
    .busy { color: var(--accent-strong); }
    .dot { font-size: 9px; font-variation-settings: 'FILL' 1; }
  `,
})
export class MoveDialog {
  private api = inject(Api);
  protected ref = inject(MatDialogRef<MoveDialog, (Order & { wholeTable: boolean }) | undefined>);
  protected order = inject<Order>(MAT_DIALOG_DATA);
  protected areas = signal<FloorArea[]>([]);
  protected whole = signal(true);
  protected target = signal<number | null>(null);
  protected picked = signal<Record<number, number>>({});
  protected busy = signal(false);

  protected movable = this.order.items
    .filter(i => i.status !== 'Cancelled' && i.quantity > i.paidQuantity)
    .map(i => ({ ...i, movable: i.quantity - i.paidQuantity }));
  protected hasPick = computed(() => Object.keys(this.picked()).length > 0);

  constructor() {
    void this.api.floor().then(a => this.areas.set(a));
  }

  pick(id: number, delta: number, max: number) {
    this.picked.update(p => {
      const next = Math.min(max, Math.max(0, (p[id] ?? 0) + delta));
      const copy = { ...p };
      if (next) copy[id] = next; else delete copy[id];
      return copy;
    });
  }

  async submit() {
    const items = this.whole() ? null : Object.entries(this.picked()).map(([id, q]) => ({ orderItemId: +id, quantity: q }));
    this.busy.set(true);
    try {
      const result = await this.api.move(this.order.id, this.target()!, items);
      this.ref.close({ ...result, wholeTable: this.whole() });
    } catch { /* interceptor shows the message */ } finally {
      this.busy.set(false);
    }
  }
}
