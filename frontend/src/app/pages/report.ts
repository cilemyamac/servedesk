import { Component, computed, inject, signal } from '@angular/core';
import { CurrencyPipe, DatePipe, DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Api } from '../core/api';
import { DayReport, unitLabel } from '../core/models';
import { todayIso } from '../core/time';

@Component({
  selector: 'app-report',
  imports: [CurrencyPipe, DatePipe, DecimalPipe, FormsModule],
  template: `
    <div class="page">
      <div class="page-head">
        <h1>Gün sonu</h1>
        <input class="input date" type="date" [max]="today" [ngModel]="date()" (ngModelChange)="setDate($event)" />
        <button class="btn icon-only" (click)="print()" title="Yazdır"><span class="icon">print</span></button>
        @if (r(); as rep) {
          @if (rep.closedAt) {
            <span class="badge ok"><span class="icon">lock</span> {{ rep.closedBy }} kapattı · {{ rep.closedAt | date: 'HH:mm' }}</span>
          } @else {
            <button class="btn primary" (click)="closeDay()" [disabled]="busy() || rep.openOrderCount > 0 || date() !== today"
                    [title]="rep.openOrderCount > 0 ? 'Önce açık masaları kapatın' : ''">
              <span class="icon">lock</span> Günü kapat
            </button>
          }
        }
      </div>

      @if (r(); as rep) {
        @if (rep.openOrderCount > 0 && !rep.closedAt) {
          <div class="alert"><span class="icon">warning</span> {{ rep.openOrderCount }} açık masa var. Gün kapatılmadan önce hesapları alınmalı.</div>
        }
        <div class="kpis">
          <div class="kpi main"><small>Net satış</small><b class="num">{{ rep.netSales | currency: 'TRY' : 'symbol-narrow' }}</b><span>{{ rep.orderCount }} adisyon</span></div>
          <div class="kpi"><small>Nakit</small><b class="num">{{ rep.cashTotal | currency: 'TRY' : 'symbol-narrow' }}</b><span>{{ share(rep.cashTotal) }}</span></div>
          <div class="kpi"><small>Kredi kartı</small><b class="num">{{ rep.cardTotal | currency: 'TRY' : 'symbol-narrow' }}</b><span>{{ share(rep.cardTotal) }}</span></div>
          <div class="kpi"><small>Ortalama adisyon</small><b class="num">{{ avg() | currency: 'TRY' : 'symbol-narrow' }}</b><span>&nbsp;</span></div>
          <div class="kpi"><small>Malzeme maliyeti</small><b class="num">{{ rep.ingredientCost | currency: 'TRY' : 'symbol-narrow' }}</b><span>Brüt kar {{ rep.netSales - rep.ingredientCost | currency: 'TRY' : 'symbol-narrow' }}</span></div>
        </div>

        <div class="grid">
          <section class="card">
            <h2>Satış özeti</h2>
            <table class="data">
              <tr><td>Brüt satış</td><td class="right num">{{ rep.grossSales | currency: 'TRY' : 'symbol-narrow' }}</td></tr>
              <tr><td>İndirim</td><td class="right num">−{{ rep.discountTotal | currency: 'TRY' : 'symbol-narrow' }}</td></tr>
              <tr><td><b>Net satış</b></td><td class="right num"><b>{{ rep.netSales | currency: 'TRY' : 'symbol-narrow' }}</b></td></tr>
              <tr><td class="muted">İkram (satışa dahil değil)</td><td class="right num muted">{{ rep.complimentaryTotal | currency: 'TRY' : 'symbol-narrow' }}</td></tr>
              <tr><td class="muted">İptal edilen satır</td><td class="right num muted">{{ rep.cancelledItemCount }}</td></tr>
            </table>
          </section>

          <section class="card">
            <h2>En çok satanlar</h2>
            @for (p of rep.topProducts; track p.productName) {
              <div class="bar-row">
                <span class="name">{{ p.productName }} <small class="muted">× {{ p.quantity }}</small></span>
                <div class="bar"><span [style.width.%]="(p.revenue / maxRevenue()) * 100"></span></div>
                <span class="num">{{ p.revenue | currency: 'TRY' : 'symbol-narrow' : '1.0-0' }}</span>
              </div>
            } @empty { <div class="muted">Bu gün satış yok.</div> }
          </section>

          <section class="card">
            <h2>Kritik stok</h2>
            @for (s of rep.criticalStock; track s.id) {
              <div class="row crit"><span class="grow">{{ s.name }}</span><b class="num">{{ s.quantity | number: '1.0-2' }} {{ unit[s.unit] }}</b></div>
            } @empty { <div class="muted">Kritik seviyede malzeme yok.</div> }
          </section>
        </div>
      }
    </div>
  `,
  styles: `
    .date { width: 170px; }
    .alert { display: flex; align-items: center; gap: 8px; padding: 12px 14px; border-radius: 12px; background: var(--warn-soft); color: var(--warn); font-weight: 600; margin-bottom: 16px; }
    .kpis { display: grid; grid-template-columns: repeat(5, 1fr); gap: 14px; margin-bottom: 16px; }
    .kpi { background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius); padding: 16px; display: flex; flex-direction: column; gap: 4px; }
    .kpi small { color: var(--muted); font-weight: 600; }
    .kpi b { font-size: 24px; font-weight: 800; }
    .kpi span { color: var(--muted); font-size: 13px; }
    .kpi.main { background: linear-gradient(150deg, rgba(224, 120, 90, 0.28), rgba(224, 120, 90, 0.08)); border-color: rgba(224, 120, 90, 0.5); }
    .kpi.main b { color: var(--accent-strong); font-size: 28px; }
    .grid { display: grid; grid-template-columns: 1fr 1.3fr 1fr; gap: 16px; align-items: start; }
    .grid h2 { margin-bottom: 12px; }
    .bar-row { display: grid; grid-template-columns: 150px 1fr 80px; gap: 10px; align-items: center; padding: 6px 0; }
    .bar-row .name { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-weight: 600; }
    .bar-row .num { text-align: right; }
    .bar { height: 10px; border-radius: 10px; background: var(--surface-3); overflow: hidden; }
    .bar span { display: block; height: 100%; background: var(--accent); border-radius: 10px; }
    .crit { padding: 8px 0; border-bottom: 1px solid var(--border); color: var(--danger); }
    @media (max-width: 1100px) { .kpis { grid-template-columns: repeat(2, 1fr); } .grid { grid-template-columns: 1fr; } }
    @media print { .page-head button, .page-head input { display: none; } }
  `,
})
export class ReportPage {
  private api = inject(Api);
  private snack = inject(MatSnackBar);
  protected today = todayIso();
  protected date = signal(this.today);
  protected r = signal<DayReport | null>(null);
  protected busy = signal(false);
  protected unit = unitLabel;

  protected avg = computed(() => { const r = this.r(); return r && r.orderCount ? r.netSales / r.orderCount : 0; });
  protected maxRevenue = computed(() => Math.max(1, ...(this.r()?.topProducts.map(p => p.revenue) ?? [])));

  constructor() { void this.load(); }

  async load() { this.r.set(await this.api.dayReport(this.date())); }
  setDate(d: string) { if (d) { this.date.set(d); void this.load(); } }
  share(v: number) { const n = this.r()?.netSales ?? 0; return n ? `%${Math.round((v / n) * 100)}` : '—'; }
  print() { window.print(); }

  async closeDay() {
    if (!confirm('Gün kapatılsın mı? Rakamlar kayda geçer.')) return;
    this.busy.set(true);
    try {
      this.r.set(await this.api.closeDay(this.date()));
      this.snack.open('Gün sonu alındı.', undefined, { duration: 2500 });
    } catch { /* interceptor */ } finally { this.busy.set(false); }
  }
}
