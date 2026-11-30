import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Api } from '../core/api';
import { Auth } from '../core/auth';
import { Realtime } from '../core/realtime';
import { KitchenItem, KitchenTicket, OrderItemStatus, itemStatusLabel } from '../core/models';
import { minutesSince } from '../core/time';

const NEXT: Partial<Record<OrderItemStatus, OrderItemStatus>> = { New: 'Preparing', Preparing: 'Ready' };

@Component({
  selector: 'app-kitchen',
  imports: [DatePipe],
  template: `
    <div class="page">
      <div class="page-head">
        <h1>Mutfak ekranı</h1>
        <span class="badge New">{{ counts().New }} yeni</span>
        <span class="badge Preparing">{{ counts().Preparing }} hazırlanıyor</span>
        <span class="badge Ready">{{ counts().Ready }} hazır</span>
        <label class="check"><input type="checkbox" [checked]="showReady()" (change)="showReady.set(!showReady())" /> Hazırları göster</label>
      </div>

      <div class="tickets">
        @for (t of visible(); track t.orderId) {
          <article class="ticket" [class.late]="age(t.firstItemAt) >= 15" [class.warn]="age(t.firstItemAt) >= 8 && age(t.firstItemAt) < 15">
            <header>
              <span class="table">{{ t.tableName }}</span>
              <span class="time num"><span class="icon">timer</span>{{ age(t.firstItemAt) }} dk</span>
            </header>
            <div class="by muted">{{ t.waiter }} · {{ t.firstItemAt | date: 'HH:mm' }}</div>
            <ul>
              @for (i of t.items; track i.id) {
                @if (showReady() || i.status !== 'Ready') {
                  <li [class]="i.status" (click)="advance(i)" [title]="nextLabel(i)">
                    <b class="qty num">{{ i.quantity }}</b>
                    <div class="grow">
                      <div class="name">{{ i.productName }}</div>
                      @if (i.note) { <div class="note"><span class="icon">priority_high</span>{{ i.note }}</div> }
                    </div>
                    <span class="badge" [class]="i.status">{{ label[i.status] }}</span>
                  </li>
                }
              }
            </ul>
            @if (canBump(t)) {
              <button class="btn ok" (click)="allReady(t)" [disabled]="busy()"><span class="icon">done_all</span> Hepsi hazır</button>
            }
          </article>
        } @empty {
          <div class="empty card"><span class="icon big">soup_kitchen</span><br />Bekleyen sipariş yok.</div>
        }
      </div>
    </div>
  `,
  styles: `
    .tickets { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 16px; align-items: start; }
    .ticket { background: var(--surface); border: 1px solid var(--border); border-top: 5px solid var(--info); border-radius: var(--radius); padding: 14px; display: flex; flex-direction: column; gap: 10px; }
    .ticket.warn { border-top-color: var(--warn); }
    .ticket.late { border-top-color: var(--danger); box-shadow: 0 0 0 3px var(--danger-soft); }
    header { display: flex; align-items: center; justify-content: space-between; }
    .table { font-size: 26px; font-weight: 800; }
    .time { display: inline-flex; align-items: center; gap: 4px; font-weight: 800; font-size: 18px; }
    .late .time { color: var(--danger); }
    .warn .time { color: var(--warn); }
    .by { font-size: 12px; margin-top: -6px; }
    ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
    li { display: flex; align-items: center; gap: 10px; padding: 10px; border-radius: 10px; background: var(--surface-2); cursor: pointer; user-select: none; }
    li:active { transform: scale(0.99); }
    li.Preparing { background: var(--warn-soft); }
    li.Ready { opacity: 0.55; cursor: default; }
    .qty { font-size: 20px; min-width: 26px; }
    .name { font-weight: 700; font-size: 16px; }
    .note { display: flex; align-items: center; gap: 4px; color: var(--warn); font-weight: 700; font-size: 13px; margin-top: 2px; }
    .note .icon { font-size: 16px; }
    .big { font-size: 48px; color: var(--surface-3); }
  `,
})
export class KitchenPage {
  private api = inject(Api);
  private auth = inject(Auth);
  protected tickets = signal<KitchenTicket[]>([]);
  protected showReady = signal(true);
  protected busy = signal(false);
  protected tick = signal(Date.now());
  protected label = itemStatusLabel;
  private knownIds = new Set<number>();

  protected visible = computed(() => this.showReady() ? this.tickets()
    : this.tickets().filter(t => t.items.some(i => i.status !== 'Ready')));
  protected counts = computed(() => {
    const c = { New: 0, Preparing: 0, Ready: 0 } as Record<string, number>;
    for (const t of this.tickets()) for (const i of t.items) c[i.status] = (c[i.status] ?? 0) + i.quantity;
    return c as { New: number; Preparing: number; Ready: number };
  });

  constructor() {
    void this.load(true);
    inject(Realtime).orderChanged.pipe(takeUntilDestroyed()).subscribe(() => this.load());
    const timer = setInterval(() => this.tick.set(Date.now()), 30_000);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  async load(first = false) {
    const tickets = await this.api.kitchenTickets();
    const ids = tickets.flatMap(t => t.items.filter(i => i.status === 'New').map(i => i.id));
    if (!first && this.auth.user()?.role === 'Kitchen' && ids.some(id => !this.knownIds.has(id))) this.chime();
    this.knownIds = new Set(ids);
    this.tickets.set(tickets);
  }

  age(iso: string) { this.tick(); return minutesSince(iso); }
  nextLabel(i: KitchenItem) { const n = NEXT[i.status]; return n ? `Dokun: ${itemStatusLabel[n]}` : ''; }
  canBump(t: KitchenTicket) { return t.items.some(i => i.status === 'New' || i.status === 'Preparing'); }

  async advance(i: KitchenItem) {
    const next = NEXT[i.status];
    if (!next || this.busy()) return;
    await this.update([[i.id, next]]);
  }

  async allReady(t: KitchenTicket) {
    await this.update(t.items.filter(i => i.status === 'New' || i.status === 'Preparing').map(i => [i.id, 'Ready'] as const));
  }

  private async update(changes: readonly (readonly [number, OrderItemStatus])[]) {
    this.busy.set(true);
    try {
      for (const [id, status] of changes) await this.api.setItemStatus(id, status);
    } catch { /* interceptor shows the message */ } finally {
      this.busy.set(false);
      await this.load();
    }
  }

  /** Short two-tone beep for new orders (Web Audio, no sound file needed). */
  private chime() {
    try {
      const ctx = new AudioContext();
      [880, 1320].forEach((f, n) => {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.frequency.value = f;
        g.gain.setValueAtTime(0.15, ctx.currentTime + n * 0.18);
        g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + n * 0.18 + 0.16);
        o.connect(g).connect(ctx.destination);
        o.start(ctx.currentTime + n * 0.18);
        o.stop(ctx.currentTime + n * 0.18 + 0.17);
      });
    } catch { /* audio not allowed until the user interacts with the page */ }
  }
}
