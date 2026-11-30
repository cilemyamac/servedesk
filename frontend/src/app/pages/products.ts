import { Component, computed, inject, signal } from '@angular/core';
import { CurrencyPipe, PercentPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Api } from '../core/api';
import { Category, ProductAdmin, StockItem, unitLabel } from '../core/models';
import { round2 } from '../core/money';

interface Draft {
  id: number | null; name: string; categoryId: number; price: number; isActive: boolean; sendToKitchen: boolean;
  recipe: { stockItemId: number; quantity: number }[];
}

@Component({
  selector: 'app-products',
  imports: [FormsModule, CurrencyPipe, PercentPipe],
  template: `
    <div class="page">
      <div class="page-head">
        <h1>Ürünler ve reçeteler</h1>
        <button class="btn primary" (click)="edit(null)"><span class="icon">add</span> Yeni ürün</button>
      </div>
      <div class="layout">
        <div class="card table-scroll">
          <table class="data">
            <thead><tr><th>Ürün</th><th>Kategori</th><th class="right">Fiyat</th><th class="right">Maliyet</th><th class="right">Kar oranı</th><th></th></tr></thead>
            <tbody>
              @for (p of products(); track p.id) {
                <tr (click)="edit(p)" [class.sel]="draft()?.id === p.id" [class.off]="!p.isActive">
                  <td><b>{{ p.name }}</b> @if (!p.isActive) { <span class="badge">Pasif</span> }</td>
                  <td class="muted">{{ p.categoryName }}</td>
                  <td class="right num">{{ p.price | currency: 'TRY' : 'symbol-narrow' }}</td>
                  <td class="right num muted">{{ p.portionCost | currency: 'TRY' : 'symbol-narrow' }}</td>
                  <td class="right num" [class.low]="margin(p.price, p.portionCost) < 0.6">{{ margin(p.price, p.portionCost) | percent: '1.0-0' }}</td>
                  <td class="muted nowrap">{{ p.recipe.length }} malzeme</td>
                </tr>
              }
            </tbody>
          </table>
        </div>

        <aside class="card side">
          @if (draft(); as d) {
            <h2>{{ d.id ? 'Ürünü düzenle' : 'Yeni ürün' }}</h2>
            <label class="field">Ad <input class="input" [(ngModel)]="d.name" (ngModelChange)="touch()" /></label>
            <div class="row">
              <label class="field grow">Kategori
                <select class="input" [(ngModel)]="d.categoryId" (ngModelChange)="touch()">
                  @for (c of categories(); track c.id) { <option [ngValue]="c.id">{{ c.name }}</option> }
                </select>
              </label>
              <label class="field price">Fiyat (₺) <input class="input num" type="number" min="0" [(ngModel)]="d.price" (ngModelChange)="touch()" /></label>
            </div>
            <div class="row wrap">
              <label class="check"><input type="checkbox" [(ngModel)]="d.isActive" /> Menüde</label>
              <label class="check"><input type="checkbox" [(ngModel)]="d.sendToKitchen" /> Mutfağa gider</label>
            </div>

            <h3>Reçete <small class="muted">(1 porsiyon)</small></h3>
            @for (line of d.recipe; track $index) {
              <div class="row">
                <select class="input grow" [(ngModel)]="line.stockItemId" (ngModelChange)="touch()">
                  @for (s of stock(); track s.id) { <option [ngValue]="s.id">{{ s.name }}</option> }
                </select>
                <input class="input num qty" type="number" min="0" step="0.001" [(ngModel)]="line.quantity" (ngModelChange)="touch()" />
                <span class="muted unit">{{ unitOf(line.stockItemId) }}</span>
                <button class="btn sm danger icon-only" (click)="removeLine($index)"><span class="icon">delete</span></button>
              </div>
            }
            <button class="btn sm" (click)="addLine()" [disabled]="!stock().length"><span class="icon">add</span> Malzeme ekle</button>

            <div class="cost">
              <div><small class="muted">Porsiyon maliyeti</small><b class="num">{{ draftCost() | currency: 'TRY' : 'symbol-narrow' }}</b></div>
              <div><small class="muted">Kar oranı</small><b class="num">{{ margin(d.price, draftCost()) | percent: '1.0-0' }}</b></div>
            </div>

            <div class="row">
              <button class="btn" (click)="draft.set(null)">Vazgeç</button>
              <button class="btn primary grow" (click)="save()" [disabled]="busy() || !d.name"><span class="icon">save</span> Kaydet</button>
            </div>
          } @else {
            <div class="empty"><span class="icon">edit_note</span><br />Fiyat ve reçeteyi düzenlemek için bir ürün seçin.</div>
          }
        </aside>
      </div>
    </div>
  `,
  styles: `
    .layout { display: grid; grid-template-columns: 1fr 420px; gap: 16px; align-items: start; }
    tr { cursor: pointer; }
    tr:hover td { background: var(--surface-2); }
    tr.sel td { background: var(--accent-soft); }
    tr.off td { opacity: 0.6; }
    .low { color: var(--warn); }
    .nowrap { white-space: nowrap; }
    .side { display: flex; flex-direction: column; gap: 12px; position: sticky; top: 76px; }
    .price { width: 120px; }
    .qty { width: 100px; }
    .unit { width: 34px; }
    .cost { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
    .cost div { background: var(--surface-2); border-radius: 12px; padding: 10px 12px; display: flex; flex-direction: column; }
    .cost b { font-size: 18px; }
    @media (max-width: 1000px) { .layout { grid-template-columns: 1fr; } .side { position: static; } }
  `,
})
export class ProductsPage {
  private api = inject(Api);
  private snack = inject(MatSnackBar);
  protected products = signal<ProductAdmin[]>([]);
  protected categories = signal<Category[]>([]);
  protected stock = signal<StockItem[]>([]);
  protected draft = signal<Draft | null>(null);
  protected busy = signal(false);
  private version = signal(0);

  protected draftCost = computed(() => {
    this.version();
    const d = this.draft();
    if (!d) return 0;
    return round2(d.recipe.reduce((sum, l) => sum + Number(l.quantity || 0) * (this.stock().find(s => s.id === l.stockItemId)?.unitCost ?? 0), 0));
  });

  constructor() {
    void Promise.all([this.api.products(), this.api.categories(), this.api.stock()]).then(([p, c, s]) => {
      this.products.set(p); this.categories.set(c); this.stock.set(s);
    });
  }

  margin(price: number, cost: number) { return price > 0 ? (price - cost) / price : 0; }
  unitOf(id: number) { const s = this.stock().find(x => x.id === id); return s ? unitLabel[s.unit] : ''; }
  touch() { this.version.update(v => v + 1); }

  edit(p: ProductAdmin | null) {
    this.draft.set(p
      ? { id: p.id, name: p.name, categoryId: p.categoryId, price: p.price, isActive: p.isActive, sendToKitchen: p.sendToKitchen,
          recipe: p.recipe.map(r => ({ stockItemId: r.stockItemId, quantity: r.quantity })) }
      : { id: null, name: '', categoryId: this.categories()[0]?.id ?? 0, price: 0, isActive: true, sendToKitchen: true, recipe: [] });
  }

  addLine() { this.draft()!.recipe.push({ stockItemId: this.stock()[0].id, quantity: 1 }); this.touch(); }
  removeLine(i: number) { this.draft()!.recipe.splice(i, 1); this.touch(); }

  async save() {
    const d = this.draft()!;
    this.busy.set(true);
    try {
      await this.api.saveProduct(d.id, { ...d, price: Number(d.price), recipe: d.recipe.map(l => ({ ...l, quantity: Number(l.quantity) })) });
      this.products.set(await this.api.products());
      this.snack.open(`${d.name} kaydedildi.`, undefined, { duration: 2000 });
      this.draft.set(null);
    } catch { /* interceptor */ } finally { this.busy.set(false); }
  }
}
