import { Component, computed, inject, signal } from '@angular/core';
import { CurrencyPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { Api } from '../core/api';
import { DiscountType, Order } from '../core/models';
import { round2 } from '../core/money';

@Component({
  selector: 'app-discount-dialog',
  imports: [FormsModule, CurrencyPipe],
  template: `
    <div class="dialog">
      <div class="dialog-head"><h2>İndirim · {{ order.tableName }}</h2></div>
      <div class="dialog-body">
        <div class="segmented full">
          <button [class.on]="type() === 'Percent'" (click)="type.set('Percent')">Yüzde (%)</button>
          <button [class.on]="type() === 'Amount'" (click)="type.set('Amount')">Tutar (₺)</button>
        </div>
        @if (type() === 'Percent') {
          <div class="quick">
            @for (p of [5, 10, 15, 20, 25]; track p) {
              <button class="btn" [class.active]="value() === p" (click)="value.set(p)">%{{ p }}</button>
            }
          </div>
        }
        <label class="field">{{ type() === 'Percent' ? 'Yüzde' : 'Tutar' }}
          <input class="input num" type="number" min="0" [ngModel]="value()" (ngModelChange)="value.set(+$event)" />
        </label>
        <div class="preview">
          <span class="muted">Ara toplam {{ order.totals.subtotal | currency: 'TRY' : 'symbol-narrow' }}</span>
          <b class="num">Yeni toplam {{ preview() | currency: 'TRY' : 'symbol-narrow' }}</b>
        </div>
      </div>
      <div class="dialog-actions">
        @if (order.discountType !== 'None') {
          <button class="btn danger" (click)="save('None', 0)" [disabled]="busy()">İndirimi kaldır</button>
        }
        <span class="grow"></span>
        <button class="btn" (click)="ref.close()">Vazgeç</button>
        <button class="btn primary" (click)="save(type(), value())" [disabled]="busy() || value() <= 0">Uygula</button>
      </div>
    </div>
  `,
  styles: `
    .segmented.full { display: flex; } .segmented.full button { flex: 1; }
    .quick { display: grid; grid-template-columns: repeat(5, 1fr); gap: 6px; }
    .preview { display: flex; flex-direction: column; gap: 4px; padding: 12px; border-radius: 12px; background: var(--surface-2); }
    .preview b { font-size: 18px; color: var(--accent-strong); }
  `,
})
export class DiscountDialog {
  private api = inject(Api);
  protected ref = inject(MatDialogRef<DiscountDialog, Order | undefined>);
  protected order = inject<Order>(MAT_DIALOG_DATA);
  protected type = signal<DiscountType>(this.order.discountType === 'Amount' ? 'Amount' : 'Percent');
  protected value = signal(this.order.discountValue || 10);
  protected busy = signal(false);

  protected preview = computed(() => {
    const s = this.order.totals.subtotal;
    const v = Math.max(0, this.value() || 0);
    return this.type() === 'Percent' ? round2(s - s * Math.min(v, 100) / 100) : Math.max(0, round2(s - v));
  });

  async save(type: DiscountType, value: number) {
    this.busy.set(true);
    try { this.ref.close(await this.api.setDiscount(this.order.id, type, value)); } catch { /* shown by interceptor */ } finally { this.busy.set(false); }
  }
}
