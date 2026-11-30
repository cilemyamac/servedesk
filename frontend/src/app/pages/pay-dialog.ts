import { Component, computed, inject, signal } from '@angular/core';
import { CurrencyPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { Api } from '../core/api';
import { ItemQuantity, Order, PaymentMethod } from '../core/models';
import { equalSplit, itemsAmount, round2 } from '../core/money';

type Mode = 'all' | 'items' | 'equal';

@Component({
  selector: 'app-pay-dialog',
  imports: [CurrencyPipe, FormsModule],
  template: `
    <div class="dialog">
      <div class="dialog-head">
        <h2>Ödeme · {{ order().tableName }}</h2>
        <button class="btn ghost icon-only" (click)="close()"><span class="icon">close</span></button>
      </div>

      <div class="summary">
        <div><small>Toplam</small><b class="num">{{ order().totals.total | currency: 'TRY' : 'symbol-narrow' }}</b></div>
        <div><small>Ödenen</small><b class="num ok">{{ order().totals.paid | currency: 'TRY' : 'symbol-narrow' }}</b></div>
        <div class="rem"><small>Kalan</small><b class="num">{{ order().totals.remaining | currency: 'TRY' : 'symbol-narrow' }}</b></div>
      </div>

      <div class="segmented full">
        <button [class.on]="mode() === 'all'" (click)="mode.set('all')"><span class="icon">receipt</span> Tamamı</button>
        <button [class.on]="mode() === 'items'" (click)="mode.set('items')"><span class="icon">checklist</span> Ürün seçerek</button>
        <button [class.on]="mode() === 'equal'" (click)="mode.set('equal')"><span class="icon">group</span> Eşit böl</button>
      </div>

      <div class="dialog-body">
        @switch (mode()) {
          @case ('items') {
            <div class="items">
              @for (i of unpaidItems(); track i.id) {
                <div class="item" [class.picked]="picked()[i.id]">
                  <div class="grow">
                    <b>{{ i.productName }}</b>
                    <small class="muted"> · {{ i.unitPrice | currency: 'TRY' : 'symbol-narrow' }}{{ i.isComplimentary ? ' · ikram' : '' }}</small>
                  </div>
                  <button class="btn sm icon-only" (click)="pick(i.id, -1, i.unpaid)" [disabled]="!picked()[i.id]"><span class="icon">remove</span></button>
                  <span class="num count">{{ picked()[i.id] || 0 }} / {{ i.unpaid }}</span>
                  <button class="btn sm icon-only" (click)="pick(i.id, 1, i.unpaid)" [disabled]="(picked()[i.id] || 0) >= i.unpaid"><span class="icon">add</span></button>
                </div>
              } @empty { <div class="empty">Seçilecek ürün kalmadı. "Tamamı" ile ödeyin.</div> }
            </div>
            @if (order().totals.discount > 0) { <small class="muted">İndirim seçilen ürünlere oranla dağıtılır.</small> }
          }
          @case ('equal') {
            <div class="row">
              <span class="grow">Kaç kişi ödeyecek?</span>
              <button class="btn icon-only" (click)="people.set(max(1, people() - 1))"><span class="icon">remove</span></button>
              <b class="num people">{{ people() }}</b>
              <button class="btn icon-only" (click)="people.set(people() + 1)"><span class="icon">add</span></button>
            </div>
            <div class="shares">
              @for (s of shares(); track $index) {
                <span class="badge" [class.accent]="$index === 0">{{ $index + 1 }}. kişi · {{ s | currency: 'TRY' : 'symbol-narrow' }}</span>
              }
            </div>
            <small class="muted">Her ödemede bir kişinin payı alınır, kalanlar kalan kişilere yeniden bölünür.</small>
          }
        }

        <div class="due">
          <span>Alınacak</span>
          <b class="num">{{ amount() | currency: 'TRY' : 'symbol-narrow' }}</b>
        </div>

        <div class="segmented full">
          <button [class.on]="method() === 'Cash'" (click)="method.set('Cash')"><span class="icon">payments</span> Nakit</button>
          <button [class.on]="method() === 'Card'" (click)="method.set('Card')"><span class="icon">credit_card</span> Kredi kartı</button>
        </div>

        @if (method() === 'Cash') {
          <div class="cash">
            <label class="field grow">Verilen nakit
              <input class="input num" type="number" min="0" step="0.01" [ngModel]="cashGiven()" (ngModelChange)="cashGiven.set($event)" placeholder="Tam tutar" />
            </label>
            <div class="quick">
              @for (q of quickCash(); track q) { <button class="btn sm" (click)="cashGiven.set(q)">{{ q }} ₺</button> }
            </div>
          </div>
          @if (change() > 0) {
            <div class="change">Para üstü <b class="num">{{ change() | currency: 'TRY' : 'symbol-narrow' }}</b></div>
          }
        }

        @if (lastResult(); as r) {
          <div class="done"><span class="icon">check_circle</span> {{ r }}</div>
        }
      </div>

      <div class="dialog-actions">
        <button class="btn" (click)="close()">Kapat</button>
        <button class="btn ok lg" (click)="pay()" [disabled]="busy() || amount() <= 0 || cashShort()">
          <span class="icon">done</span> {{ amount() | currency: 'TRY' : 'symbol-narrow' }} tahsil et
        </button>
      </div>
    </div>
  `,
  styles: `
    .summary { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
    .summary div { background: var(--surface-2); border-radius: 12px; padding: 10px 12px; display: flex; flex-direction: column; gap: 2px; }
    .summary small { color: var(--muted); font-size: 12px; }
    .summary b { font-size: 18px; }
    .summary .ok { color: var(--ok); }
    .summary .rem { background: var(--accent-soft); }
    .summary .rem b { color: var(--accent-strong); }
    .segmented.full { display: flex; }
    .segmented.full button { flex: 1; display: inline-flex; align-items: center; justify-content: center; gap: 6px; }
    .items { display: flex; flex-direction: column; gap: 6px; }
    .item { display: flex; align-items: center; gap: 8px; padding: 8px 10px; border-radius: 10px; background: var(--surface-2); border: 1px solid transparent; }
    .item.picked { border-color: var(--accent); background: var(--accent-soft); }
    .count { min-width: 44px; text-align: center; font-weight: 700; }
    .people { font-size: 22px; min-width: 30px; text-align: center; }
    .shares { display: flex; flex-wrap: wrap; gap: 6px; }
    .due { display: flex; align-items: baseline; justify-content: space-between; padding: 12px 14px; border-radius: 12px; background: var(--surface-2); }
    .due b { font-size: 26px; color: var(--accent-strong); }
    .cash { display: flex; gap: 10px; align-items: flex-end; flex-wrap: wrap; }
    .quick { display: flex; gap: 6px; flex-wrap: wrap; }
    .change { padding: 12px 14px; border-radius: 12px; background: var(--ok-soft); color: var(--ok); display: flex; justify-content: space-between; font-weight: 700; }
    .change b { font-size: 22px; }
    .done { display: flex; align-items: center; gap: 8px; color: var(--ok); font-weight: 700; }
  `,
})
export class PayDialog {
  private api = inject(Api);
  private ref = inject(MatDialogRef<PayDialog, boolean>);
  protected order = signal(inject<Order>(MAT_DIALOG_DATA));
  protected mode = signal<Mode>('all');
  protected method = signal<PaymentMethod>('Cash');
  protected cashGiven = signal<number | null>(null);
  protected picked = signal<Record<number, number>>({});
  protected people = signal(2);
  protected busy = signal(false);
  protected lastResult = signal<string | null>(null);
  protected max = Math.max;

  protected unpaidItems = computed(() => this.order().items
    .filter(i => i.status !== 'Cancelled' && i.quantity > i.paidQuantity)
    .map(i => ({ ...i, unpaid: i.quantity - i.paidQuantity })));

  protected shares = computed(() => equalSplit(this.order().totals.remaining, this.people()));

  /** Mirrors the server's calculation (OrderMath) so the cashier sees the exact figure before charging. */
  protected amount = computed(() => {
    const t = this.order().totals;
    switch (this.mode()) {
      case 'items': {
        const sel = Object.entries(this.picked()).map(([id, q]) => ({ item: this.order().items.find(i => i.id === +id)!, quantity: q }));
        return Math.min(itemsAmount(sel, t.subtotal, t.total), t.remaining);
      }
      case 'equal': return this.shares()[0] ?? 0;
      default: return t.remaining;
    }
  });
  protected change = computed(() => {
    const given = Number(this.cashGiven());
    return given > this.amount() ? round2(given - this.amount()) : 0;
  });
  protected cashShort = computed(() => this.method() === 'Cash' && !!this.cashGiven() && Number(this.cashGiven()) < this.amount());
  protected quickCash = computed(() => {
    const a = this.amount();
    return [...new Set([50, 100, 200, 500, 1000].map(n => Math.ceil(a / n) * n))].filter(v => v > a).slice(0, 4);
  });

  pick(id: number, delta: number, maxQty: number) {
    this.picked.update(p => {
      const next = Math.min(maxQty, Math.max(0, (p[id] ?? 0) + delta));
      const copy = { ...p };
      if (next) copy[id] = next; else delete copy[id];
      return copy;
    });
  }

  async pay() {
    this.busy.set(true);
    const cash = this.method() === 'Cash' && this.cashGiven() ? Number(this.cashGiven()) : undefined;
    const body: { method: PaymentMethod; amount?: number; items?: ItemQuantity[]; cashGiven?: number } = { method: this.method(), cashGiven: cash };
    if (this.mode() === 'items') body.items = Object.entries(this.picked()).map(([id, q]) => ({ orderItemId: +id, quantity: q }));
    else body.amount = this.amount();
    try {
      const r = await this.api.pay(this.order().id, body);
      if (r.orderClosed && r.change === 0) { this.ref.close(true); return; }
      this.order.set(r.order);
      this.picked.set({});
      this.cashGiven.set(null);
      if (this.mode() === 'equal' && this.people() > 1) this.people.update(p => p - 1);
      const method = this.method() === 'Cash' ? 'Nakit' : 'Kart';
      const tl = (v: number) => v.toLocaleString('tr-TR', { style: 'currency', currency: 'TRY' });
      this.lastResult.set(`${method} ${tl(r.paid)} alındı` + (r.change ? ` · para üstü ${tl(r.change)}` : '') +
        (r.orderClosed ? ' · Hesap kapandı.' : ''));
    } catch { /* interceptor shows the message */ } finally {
      this.busy.set(false);
    }
  }

  close() {
    this.ref.close(this.order().status === 'Closed');
  }
}
