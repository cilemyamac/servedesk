import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { CurrencyPipe } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { Api } from '../core/api';
import { Realtime } from '../core/realtime';
import { FloorArea } from '../core/models';
import { minutesSince } from '../core/time';

@Component({
  selector: 'app-floor',
  imports: [RouterLink, CurrencyPipe],
  template: `
    <div class="page">
      <div class="page-head">
        <h1>Masalar</h1>
        <div class="summary">
          <span><b class="num">{{ openCount() }}</b> dolu</span>
          <span><b class="num">{{ freeCount() }}</b> boş</span>
          <span class="accent"><b class="num">{{ openTotal() | currency: 'TRY' : 'symbol-narrow' }}</b> açık hesap</span>
        </div>
        <div class="segmented">
          <button [class.on]="areaId() === 0" (click)="areaId.set(0)">Tümü</button>
          @for (a of areas(); track a.id) {
            <button [class.on]="areaId() === a.id" (click)="areaId.set(a.id)">{{ a.name }}</button>
          }
        </div>
      </div>

      @for (a of visibleAreas(); track a.id) {
        <section>
          <h2 class="area">{{ a.name }}</h2>
          <div class="tables">
            @for (t of a.tables; track t.id) {
              <a class="table" [routerLink]="['/masa', t.id]" [class.busy]="t.orderId" [class.ready]="t.readyItemCount > 0">
                <div class="top">
                  <span class="name">{{ t.name }}</span>
                  @if (t.readyItemCount > 0) {
                    <span class="badge Ready"><span class="icon">notifications_active</span>{{ t.readyItemCount }} hazır</span>
                  }
                </div>
                @if (t.orderId) {
                  <div class="total num">{{ t.total | currency: 'TRY' : 'symbol-narrow' }}</div>
                  <div class="meta">
                    <span><span class="icon">schedule</span>{{ elapsed(t.openedAt) }}</span>
                    <span><span class="icon">restaurant</span>{{ t.activeItemCount }}</span>
                  </div>
                  <div class="waiter muted">{{ t.waiter }}</div>
                } @else {
                  <div class="free"><span class="icon">chair</span> Boş · {{ t.seats }} kişilik</div>
                }
              </a>
            }
          </div>
        </section>
      }
    </div>
  `,
  styles: `
    .summary { display: flex; gap: 18px; color: var(--muted); }
    .summary b { color: var(--text); font-size: 16px; }
    .summary .accent b { color: var(--accent-strong); }
    .area { margin: 22px 0 12px; color: var(--muted); font-size: 13px; text-transform: uppercase; letter-spacing: 0.08em; }
    .tables { display: grid; grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); gap: 14px; }
    .table {
      position: relative; min-height: 136px; padding: 14px; border-radius: var(--radius);
      background: var(--surface); border: 1px solid var(--border); display: flex; flex-direction: column; gap: 6px;
      transition: transform 0.1s, border-color 0.15s;
      &:hover { border-color: var(--muted); }
      &:active { transform: scale(0.98); }
      &.busy { background: linear-gradient(160deg, rgba(224, 120, 90, 0.20), rgba(224, 120, 90, 0.06)); border-color: rgba(224, 120, 90, 0.55); }
      &.ready { border-color: var(--ok); box-shadow: 0 0 0 3px var(--ok-soft); }
    }
    .top { display: flex; justify-content: space-between; align-items: center; gap: 6px; }
    .name { font-size: 20px; font-weight: 800; }
    .total { font-size: 22px; font-weight: 800; color: var(--accent-strong); margin-top: auto; }
    .meta { display: flex; gap: 12px; color: var(--text); font-size: 13px; font-weight: 600; }
    .meta span { display: inline-flex; align-items: center; gap: 4px; }
    .meta .icon { font-size: 16px; color: var(--muted); }
    .waiter { font-size: 12px; }
    .free { margin-top: auto; color: var(--muted); display: flex; align-items: center; gap: 6px; font-size: 13px; }
    .badge .icon { font-size: 14px; }
    @media (max-width: 700px) { .summary { width: 100%; order: 3; } }
  `,
})
export class FloorPage {
  private api = inject(Api);
  protected areas = signal<FloorArea[]>([]);
  protected areaId = signal(0);
  protected tick = signal(Date.now());

  protected visibleAreas = computed(() => this.areaId() ? this.areas().filter(a => a.id === this.areaId()) : this.areas());
  private allTables = computed(() => this.areas().flatMap(a => a.tables));
  protected openCount = computed(() => this.allTables().filter(t => t.orderId).length);
  protected freeCount = computed(() => this.allTables().length - this.openCount());
  protected openTotal = computed(() => this.allTables().reduce((s, t) => s + (t.total ?? 0), 0));

  constructor() {
    void this.load();
    inject(Realtime).orderChanged.pipe(takeUntilDestroyed()).subscribe(() => this.load());
    const timer = setInterval(() => this.tick.set(Date.now()), 30_000);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  async load() {
    this.areas.set(await this.api.floor());
  }

  elapsed(openedAt: string | null) {
    this.tick();
    const m = minutesSince(openedAt);
    return m < 60 ? `${m} dk` : `${Math.floor(m / 60)} sa ${m % 60} dk`;
  }
}
