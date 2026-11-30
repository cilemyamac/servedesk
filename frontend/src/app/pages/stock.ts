import { Component, computed, inject, signal } from '@angular/core';
import { CurrencyPipe, DatePipe, DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Api } from '../core/api';
import { Auth } from '../core/auth';
import { Realtime } from '../core/realtime';
import { StockItem, StockMovement, StockMovementType, StockUnit, movementLabel, unitLabel } from '../core/models';

type EntryType = Extract<StockMovementType, 'Purchase' | 'Waste' | 'Adjustment'>;

@Component({
  selector: 'app-stock',
  imports: [FormsModule, DecimalPipe, DatePipe, CurrencyPipe],
  template: `
    <div class="page">
      <div class="page-head">
        <h1>Stok</h1>
        <span class="badge danger">{{ criticalCount() }} kritik</span>
        <label class="check"><input type="checkbox" [checked]="onlyCritical()" (change)="onlyCritical.set(!onlyCritical())" /> Sadece kritik</label>
        <input class="input search" placeholder="Malzeme ara" [ngModel]="q()" (ngModelChange)="q.set($event)" />
        @if (auth.hasRole('Admin')) {
          <button class="btn" (click)="creating.set(!creating())"><span class="icon">add</span> Yeni malzeme</button>
        }
      </div>

      @if (creating()) {
        <form class="card create" (ngSubmit)="create()">
          <label class="field grow">Ad <input class="input" name="n" [(ngModel)]="newItem.name" required /></label>
          <label class="field">Birim
            <select class="input" name="u" [(ngModel)]="newItem.unit">
              <option value="Gram">Gram</option><option value="Milliliter">Mililitre</option><option value="Piece">Adet</option>
            </select>
          </label>
          <label class="field">Kritik seviye <input class="input" type="number" name="c" [(ngModel)]="newItem.criticalLevel" /></label>
          <label class="field">Birim maliyet (₺) <input class="input" type="number" step="0.0001" name="k" [(ngModel)]="newItem.unitCost" /></label>
          <button class="btn primary" type="submit">Kaydet</button>
        </form>
      }

      <div class="layout">
        <div class="card table-scroll">
          <table class="data">
            <thead><tr><th>Malzeme</th><th class="right">Mevcut</th><th class="right">Kritik</th><th>Seviye</th><th class="right">Birim maliyet</th></tr></thead>
            <tbody>
              @for (s of filtered(); track s.id) {
                <tr (click)="select(s)" [class.sel]="selected()?.id === s.id">
                  <td><b>{{ s.name }}</b></td>
                  <td class="right num" [class.crit]="s.isCritical">{{ s.quantity | number: '1.0-2' }} {{ unit[s.unit] }}</td>
                  <td class="right num muted">{{ s.criticalLevel | number: '1.0-2' }}</td>
                  <td><div class="bar"><span [style.width.%]="level(s)" [class.crit]="s.isCritical"></span></div></td>
                  <td class="right num muted">{{ s.unitCost | currency: 'TRY' : 'symbol-narrow' : '1.2-4' }}</td>
                </tr>
              }
            </tbody>
          </table>
        </div>

        <aside class="card side">
          @if (selected(); as s) {
            <h2>{{ s.name }}</h2>
            <div class="big num" [class.crit]="s.isCritical">{{ s.quantity | number: '1.0-2' }} <small>{{ unit[s.unit] }}</small></div>
            <div class="segmented full">
              <button [class.on]="entryType() === 'Purchase'" (click)="entryType.set('Purchase')">Alım</button>
              <button [class.on]="entryType() === 'Waste'" (click)="entryType.set('Waste')">Zayi</button>
              <button [class.on]="entryType() === 'Adjustment'" (click)="entryType.set('Adjustment')">Sayım</button>
            </div>
            <label class="field">{{ entryType() === 'Adjustment' ? 'Sayılan miktar' : 'Miktar' }} ({{ unit[s.unit] }})
              <input class="input num" type="number" min="0" [(ngModel)]="qty" />
            </label>
            @if (entryType() === 'Purchase') {
              <label class="field">Birim maliyet (₺, isteğe bağlı) <input class="input num" type="number" min="0" step="0.0001" [(ngModel)]="cost" /></label>
            }
            <label class="field">Not <input class="input" [(ngModel)]="note" maxlength="200" placeholder="Tedarikçi, sebep..." /></label>
            <button class="btn primary" (click)="saveEntry(s)" [disabled]="busy() || qty === null">
              <span class="icon">save</span> {{ movement[entryType()] }} kaydet
            </button>

            <h3>Son hareketler</h3>
            <div class="moves">
              @for (m of movements(); track m.id) {
                <div class="move">
                  <span class="badge" [class.ok]="m.quantity > 0" [class.danger]="m.quantity < 0">{{ movement[m.type] }}</span>
                  <span class="num" [class.pos]="m.quantity > 0">{{ m.quantity > 0 ? '+' : '' }}{{ m.quantity | number: '1.0-2' }}</span>
                  <span class="muted grow">{{ m.note || m.user }}</span>
                  <small class="muted">{{ m.createdAt | date: 'dd.MM HH:mm' }}</small>
                </div>
              } @empty { <div class="muted">Hareket yok.</div> }
            </div>
          } @else {
            <div class="empty"><span class="icon">touch_app</span><br />Alım, zayi ya da sayım girmek için soldan bir malzeme seçin.</div>
          }
        </aside>
      </div>
    </div>
  `,
  styles: `
    .search { width: 200px; }
    .create { display: flex; gap: 12px; align-items: flex-end; flex-wrap: wrap; margin-bottom: 16px; }
    .layout { display: grid; grid-template-columns: 1fr 380px; gap: 16px; align-items: start; }
    tr { cursor: pointer; }
    tr:hover td { background: var(--surface-2); }
    tr.sel td { background: var(--accent-soft); }
    .crit { color: var(--danger); font-weight: 800; }
    .bar { width: 120px; height: 8px; border-radius: 8px; background: var(--surface-3); overflow: hidden; }
    .bar span { display: block; height: 100%; background: var(--ok); }
    .bar span.crit { background: var(--danger); }
    .side { display: flex; flex-direction: column; gap: 12px; position: sticky; top: 76px; }
    .big { font-size: 30px; font-weight: 800; }
    .big small { font-size: 15px; color: var(--muted); }
    .segmented.full { display: flex; } .segmented.full button { flex: 1; }
    .moves { display: flex; flex-direction: column; gap: 6px; max-height: 300px; overflow: auto; }
    .move { display: flex; align-items: center; gap: 8px; font-size: 13px; }
    .pos { color: var(--ok); }
    @media (max-width: 1000px) { .layout { grid-template-columns: 1fr; } .side { position: static; } }
  `,
})
export class StockPage {
  private api = inject(Api);
  private snack = inject(MatSnackBar);
  protected auth = inject(Auth);
  protected unit = unitLabel;
  protected movement = movementLabel;

  protected items = signal<StockItem[]>([]);
  protected q = signal('');
  protected onlyCritical = signal(false);
  protected selected = signal<StockItem | null>(null);
  protected movements = signal<StockMovement[]>([]);
  protected entryType = signal<EntryType>('Purchase');
  protected busy = signal(false);
  protected creating = signal(false);
  protected qty: number | null = null;
  protected cost: number | null = null;
  protected note = '';
  protected newItem = { name: '', unit: 'Gram' as StockUnit, criticalLevel: 0, unitCost: 0 };

  protected criticalCount = computed(() => this.items().filter(s => s.isCritical).length);
  protected filtered = computed(() => {
    const q = this.q().trim().toLocaleLowerCase('tr');
    return this.items()
      .filter(s => !this.onlyCritical() || s.isCritical)
      .filter(s => !q || s.name.toLocaleLowerCase('tr').includes(q))
      .sort((a, b) => Number(b.isCritical) - Number(a.isCritical) || a.name.localeCompare(b.name, 'tr'));
  });

  constructor() {
    void this.load();
    inject(Realtime).stockChanged.pipe(takeUntilDestroyed()).subscribe(() => this.load());
  }

  async load() {
    const items = await this.api.stock();
    this.items.set(items);
    const sel = this.selected();
    if (sel) {
      this.selected.set(items.find(i => i.id === sel.id) ?? null);
      this.movements.set(await this.api.movements(sel.id));
    }
  }

  async select(s: StockItem) {
    this.selected.set(s);
    this.qty = null;
    this.cost = null;
    this.note = '';
    this.movements.set(await this.api.movements(s.id));
  }

  level(s: StockItem) {
    const full = Math.max(s.criticalLevel * 4, 1);
    return Math.max(2, Math.min(100, (s.quantity / full) * 100));
  }

  async saveEntry(s: StockItem) {
    if (this.qty === null) return;
    this.busy.set(true);
    try {
      await this.api.stockEntry(s.id, { type: this.entryType(), quantity: Number(this.qty), unitCost: this.cost, note: this.note });
      this.snack.open(`${s.name}: ${movementLabel[this.entryType()]} kaydedildi.`, undefined, { duration: 2000 });
      this.qty = null; this.cost = null; this.note = '';
      await this.load();
    } catch { /* interceptor */ } finally { this.busy.set(false); }
  }

  async create() {
    try {
      await this.api.createStockItem({ ...this.newItem, criticalLevel: +this.newItem.criticalLevel, unitCost: +this.newItem.unitCost });
      this.newItem = { name: '', unit: 'Gram', criticalLevel: 0, unitCost: 0 };
      this.creating.set(false);
      await this.load();
    } catch { /* interceptor */ }
  }
}
