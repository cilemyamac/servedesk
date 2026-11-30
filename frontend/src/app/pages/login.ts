import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Auth } from '../core/auth';

const DEMO = [
  { username: 'garson', label: 'Garson', icon: 'person' },
  { username: 'mutfak', label: 'Mutfak', icon: 'skillet' },
  { username: 'kasa', label: 'Kasiyer', icon: 'point_of_sale' },
  { username: 'yonetici', label: 'Yönetici', icon: 'shield_person' },
];

@Component({
  selector: 'app-login',
  imports: [FormsModule],
  template: `
    <div class="wrap">
      <section class="hero">
        <div class="logo"><span class="icon">room_service</span></div>
        <h1>Serve<b>Desk</b></h1>
        <p>Restoran ve kafeler için sipariş, mutfak ekranı, ödeme ve stok takibi tek yerde.</p>
        <ul>
          <li><span class="icon">touch_app</span> Dokunmatik sipariş ve masa planı</li>
          <li><span class="icon">skillet</span> Canlı mutfak ekranı (KDS)</li>
          <li><span class="icon">call_split</span> Ürüne göre hesap bölme, masa transferi</li>
          <li><span class="icon">inventory_2</span> Reçeteden otomatik stok düşümü</li>
        </ul>
      </section>

      <form class="card login" (ngSubmit)="submit()">
        <h2>Giriş yap</h2>
        <label class="field">Kullanıcı adı
          <input class="input" name="username" [(ngModel)]="username" autocomplete="username" required />
        </label>
        <label class="field">Şifre
          <input class="input" name="password" type="password" [(ngModel)]="password" autocomplete="current-password" required />
        </label>
        <button class="btn primary lg" type="submit" [disabled]="busy()">Giriş</button>

        <div class="demo">
          <span class="muted">Demo hesapları (şifre: <code>demo1234</code>)</span>
          <div class="grid">
            @for (d of demo; track d.username) {
              <button type="button" class="btn" (click)="quick(d.username)" [disabled]="busy()">
                <span class="icon">{{ d.icon }}</span>{{ d.label }}
              </button>
            }
          </div>
        </div>
      </form>
    </div>
  `,
  styles: `
    .wrap {
      min-height: 100vh; display: grid; grid-template-columns: 1.1fr 0.9fr; gap: 48px; align-items: center;
      max-width: 1100px; margin: 0 auto; padding: 32px 24px;
    }
    .hero h1 { font-size: 44px; font-weight: 500; margin: 18px 0 10px; }
    .hero h1 b { color: var(--accent); font-weight: 800; }
    .hero p { color: var(--muted); font-size: 17px; line-height: 1.6; max-width: 440px; }
    .hero ul { list-style: none; padding: 0; margin: 26px 0 0; display: grid; gap: 12px; }
    .hero li { display: flex; align-items: center; gap: 12px; font-weight: 600; }
    .hero li .icon { color: var(--accent); background: var(--accent-soft); padding: 8px; border-radius: 10px; }
    .logo { width: 64px; height: 64px; border-radius: 18px; background: var(--accent); color: #1a0f0b; display: grid; place-items: center; }
    .logo .icon { font-size: 36px; }
    .login { display: flex; flex-direction: column; gap: 16px; padding: 28px; box-shadow: var(--shadow); }
    .demo { border-top: 1px solid var(--border); padding-top: 16px; display: flex; flex-direction: column; gap: 10px; font-size: 13px; }
    .demo code { color: var(--accent-strong); }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
    @media (max-width: 820px) { .wrap { grid-template-columns: 1fr; gap: 28px; } .hero h1 { font-size: 34px; } }
  `,
})
export class LoginPage {
  private auth = inject(Auth);
  protected demo = DEMO;
  protected username = '';
  protected password = '';
  protected busy = signal(false);

  async submit() {
    if (!this.username || !this.password) return;
    this.busy.set(true);
    try { await this.auth.login(this.username, this.password); } catch { /* interceptor shows the message */ } finally { this.busy.set(false); }
  }

  quick(username: string) {
    this.username = username;
    this.password = 'demo1234';
    void this.submit();
  }
}
