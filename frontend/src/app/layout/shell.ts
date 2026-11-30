import { Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { Auth } from '../core/auth';
import { Realtime } from '../core/realtime';
import { UserRole, roleLabel } from '../core/models';

interface NavItem { path: string; label: string; icon: string; roles: UserRole[]; }

const NAV: NavItem[] = [
  { path: '/masalar', label: 'Masalar', icon: 'table_restaurant', roles: ['Waiter', 'Cashier'] },
  { path: '/mutfak', label: 'Mutfak', icon: 'skillet', roles: ['Kitchen', 'Waiter', 'Cashier'] },
  { path: '/stok', label: 'Stok', icon: 'inventory_2', roles: ['Cashier'] },
  { path: '/urunler', label: 'Ürünler', icon: 'menu_book', roles: ['Admin'] },
  { path: '/gun-sonu', label: 'Gün Sonu', icon: 'monitoring', roles: ['Cashier'] },
];

@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, DatePipe],
  template: `
    <header class="bar">
      <a class="brand" routerLink="/">
        <span class="logo"><span class="icon">room_service</span></span>
        <span>Serve<b>Desk</b></span>
      </a>
      <nav>
        @for (item of nav(); track item.path) {
          <a [routerLink]="item.path" routerLinkActive="on">
            <span class="icon">{{ item.icon }}</span><span class="label">{{ item.label }}</span>
          </a>
        }
      </nav>
      <div class="right">
        <span class="live" [class.off]="!realtime.connected()" [title]="realtime.connected() ? 'Canlı bağlantı açık' : 'Canlı bağlantı yok'"></span>
        <span class="clock num">{{ now() | date: 'HH:mm' }}</span>
        <div class="who">
          <b>{{ auth.user()?.fullName }}</b>
          <small>{{ roleName() }}</small>
        </div>
        <button class="btn ghost icon-only" (click)="auth.logout()" title="Çıkış yap"><span class="icon">logout</span></button>
      </div>
    </header>
    <main><router-outlet /></main>
  `,
  styles: `
    :host { display: flex; flex-direction: column; min-height: 100vh; }
    .bar {
      position: sticky; top: 0; z-index: 10; display: flex; align-items: center; gap: 18px;
      padding: 10px 20px; background: rgba(18, 19, 24, 0.92); backdrop-filter: blur(10px);
      border-bottom: 1px solid var(--border);
    }
    .brand { display: flex; align-items: center; gap: 10px; font-size: 18px; font-weight: 500; }
    .brand b { color: var(--accent); font-weight: 800; }
    .logo { width: 34px; height: 34px; border-radius: 10px; background: var(--accent); color: #1a0f0b; display: grid; place-items: center; }
    nav { display: flex; gap: 4px; flex: 1; overflow-x: auto; }
    nav a {
      display: flex; align-items: center; gap: 8px; padding: 9px 14px; border-radius: 10px;
      color: var(--muted); font-weight: 600; white-space: nowrap;
      &:hover { background: var(--surface-2); color: var(--text); }
      &.on { background: var(--accent-soft); color: var(--accent-strong); }
    }
    .right { display: flex; align-items: center; gap: 14px; }
    .live { width: 9px; height: 9px; border-radius: 50%; background: var(--ok); box-shadow: 0 0 0 4px var(--ok-soft); }
    .live.off { background: var(--danger); box-shadow: 0 0 0 4px var(--danger-soft); }
    .clock { font-weight: 700; font-size: 16px; }
    .who { display: flex; flex-direction: column; line-height: 1.2; text-align: right; }
    .who small { color: var(--muted); font-size: 12px; }
    main { flex: 1; }
    @media (max-width: 900px) {
      .label, .who, .brand span:last-child { display: none; }
      .bar { gap: 10px; padding: 8px 12px; }
    }
  `,
})
export class Shell {
  protected auth = inject(Auth);
  protected realtime = inject(Realtime);
  protected now = signal(new Date());
  protected nav = computed(() => NAV.filter(n => this.auth.hasRole(...n.roles)));
  protected roleName = computed(() => { const u = this.auth.user(); return u ? roleLabel[u.role] : ''; });

  constructor() {
    setInterval(() => this.now.set(new Date()), 15_000);
  }
}
