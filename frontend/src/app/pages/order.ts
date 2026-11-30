import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { CurrencyPipe, DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Api } from '../core/api';
import { Auth } from '../core/auth';
import { Realtime } from '../core/realtime';
import { MenuCategory, MenuProduct, Order, OrderItem, itemStatusLabel } from '../core/models';
import { PayDialog } from './pay-dialog';
import { MoveDialog } from './move-dialog';
import { DiscountDialog } from './discount-dialog';

interface CartLine { key: number; product: MenuProduct; quantity: number; note: string; }

@Component({
  selector: 'app-order',
  imports: [CurrencyPipe, DatePipe, FormsModule, RouterLink],
  templateUrl: './order.html',
  styleUrl: './order.scss',
})
export class OrderPage {
  private api = inject(Api);
  private dialog = inject(MatDialog);
  private snack = inject(MatSnackBar);
  private router = inject(Router);
  protected auth = inject(Auth);

  /** Bound from the route parameter :tableId. */
  readonly tableId = input.required<string>();
  protected tid = computed(() => Number(this.tableId()));

  protected menu = signal<MenuCategory[]>([]);
  protected categoryId = signal(0);
  protected search = signal('');
  protected order = signal<Order | null>(null);
  protected tableName = signal('');
  protected cart = signal<CartLine[]>([]);
  protected busy = signal(false);
  protected statusLabel = itemStatusLabel;
  private cartKey = 0;

  protected products = computed(() => {
    const q = this.search().trim().toLocaleLowerCase('tr');
    const cats = this.menu();
    if (q) return cats.flatMap(c => c.products.map(p => ({ ...p, color: c.color })))
      .filter(p => p.name.toLocaleLowerCase('tr').includes(q));
    const cat = cats.find(c => c.id === this.categoryId()) ?? cats[0];
    return cat ? cat.products.map(p => ({ ...p, color: cat.color })) : [];
  });
  protected visibleItems = computed(() => (this.order()?.items ?? []).filter(i => i.status !== 'Cancelled'));
  protected cancelledCount = computed(() => (this.order()?.items ?? []).filter(i => i.status === 'Cancelled').length);
  protected cartTotal = computed(() => this.cart().reduce((s, l) => s + l.product.price * l.quantity, 0));
  protected canTill = computed(() => this.auth.hasRole('Cashier'));

  constructor() {
    void this.api.menu().then(m => { this.menu.set(m); if (m.length) this.categoryId.set(m[0].id); });
    effect(() => { const id = this.tid(); untracked(() => { this.cart.set([]); void this.load(id); }); });

    const rt = inject(Realtime);
    rt.orderChanged.pipe(takeUntilDestroyed()).subscribe(e => {
      if (e.tableId === 0 || e.tableId === this.tid() || e.orderId === this.order()?.id) void this.load(this.tid());
    });
    rt.stockChanged.pipe(takeUntilDestroyed()).subscribe(() => this.api.menu().then(m => this.menu.set(m)));
  }

  private async load(tableId: number) {
    const [order, floor] = await Promise.all([this.api.tableOrder(tableId), this.tableName() ? null : this.api.floor()]);
    if (floor) this.tableName.set(floor.flatMap(a => a.tables).find(t => t.id === tableId)?.name ?? '');
    if (tableId !== this.tid()) return;
    this.order.set(order);
    if (order) this.tableName.set(order.tableName);
  }

  // ---- cart ----
  add(p: MenuProduct) {
    this.cart.update(lines => {
      const existing = lines.find(l => l.product.id === p.id && !l.note);
      if (existing) return lines.map(l => l === existing ? { ...l, quantity: l.quantity + 1 } : l);
      return [...lines, { key: ++this.cartKey, product: p, quantity: 1, note: '' }];
    });
  }
  changeQty(line: CartLine, delta: number) {
    this.cart.update(lines => lines
      .map(l => l.key === line.key ? { ...l, quantity: l.quantity + delta } : l)
      .filter(l => l.quantity > 0));
  }
  setNote(line: CartLine, note: string) {
    this.cart.update(lines => lines.map(l => l.key === line.key ? { ...l, note } : l));
  }

  async send() {
    if (!this.cart().length) return;
    await this.run(async () => {
      const order = await this.api.addItems(this.tid(), this.cart().map(l => ({
        productId: l.product.id, quantity: l.quantity, note: l.note || null,
      })));
      this.order.set(order);
      this.cart.set([]);
      this.snack.open('Sipariş gönderildi.', undefined, { duration: 1800 });
    });
  }

  // ---- item actions ----
  serve = (i: OrderItem) => this.run(async () => this.order.set(await this.api.serveItem(i.id)));
  toggleComp = (i: OrderItem) => this.run(async () => this.order.set(await this.api.setComplimentary(i.id, !i.isComplimentary)));
  async cancel(i: OrderItem) {
    const restore = i.status === 'New';
    const msg = `${i.quantity} × ${i.productName} iptal edilsin mi?` +
      (restore ? '' : '\nMutfak hazırlamaya başladı, malzemeler zayi sayılır.');
    if (!confirm(msg)) return;
    await this.run(async () => {
      const o = await this.api.cancelItem(i.id);
      this.order.set(o.status === 'Open' ? o : null);
    });
  }

  // ---- dialogs ----
  openPay() {
    const o = this.order();
    if (!o) return;
    this.dialog.open(PayDialog, { data: o, width: '640px', maxWidth: '96vw', autoFocus: false })
      .afterClosed().subscribe((closed?: boolean) => {
        if (closed) {
          this.snack.open(`${o.tableName} hesabı kapandı.`, undefined, { duration: 2500 });
          void this.router.navigateByUrl('/masalar');
        } else void this.load(this.tid());
      });
  }

  openMove() {
    const o = this.order();
    if (!o) return;
    this.dialog.open(MoveDialog, { data: o, width: '720px', maxWidth: '96vw', autoFocus: false })
      .afterClosed().subscribe((target?: Order & { wholeTable: boolean }) => {
        if (!target) return;
        this.snack.open(`${target.tableName} masasına taşındı.`, undefined, { duration: 2500 });
        if (target.wholeTable) void this.router.navigate(['/masa', target.tableId]);
        else void this.load(this.tid());
      });
  }

  openDiscount() {
    const o = this.order();
    if (!o) return;
    this.dialog.open(DiscountDialog, { data: o, width: '420px', maxWidth: '96vw' })
      .afterClosed().subscribe((updated?: Order) => updated && this.order.set(updated));
  }

  private async run(fn: () => Promise<void>) {
    if (this.busy()) return;
    this.busy.set(true);
    try { await fn(); } catch { /* interceptor shows the message */ } finally { this.busy.set(false); }
  }
}
