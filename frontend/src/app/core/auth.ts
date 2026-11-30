import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { MatSnackBar } from '@angular/material/snack-bar';
import { catchError, throwError } from 'rxjs';
import { Api } from './api';
import { User, UserRole } from './models';

const STORAGE_KEY = 'servedesk.session';
interface Session { token: string; expiresAt: string; user: User; }

@Injectable({ providedIn: 'root' })
export class Auth {
  private api = inject(Api);
  private router = inject(Router);
  private session = signal<Session | null>(Auth.restore());

  readonly user = computed(() => this.session()?.user ?? null);
  readonly token = computed(() => this.session()?.token ?? null);

  async login(username: string, password: string) {
    const r = await this.api.login(username, password);
    this.session.set(r);
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(r)); } catch { /* private mode: session lasts until reload */ }
    await this.router.navigateByUrl(Auth.homeFor(r.user.role));
  }

  logout() {
    this.session.set(null);
    try { localStorage.removeItem(STORAGE_KEY); } catch { /* ignore */ }
    this.router.navigateByUrl('/giris');
  }

  hasRole(...roles: UserRole[]) {
    const u = this.user();
    return !!u && (u.role === 'Admin' || roles.includes(u.role));
  }

  static homeFor(role: UserRole) {
    return role === 'Kitchen' ? '/mutfak' : '/masalar';
  }

  private static restore(): Session | null {
    try {
      const s = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Session | null;
      return s && new Date(s.expiresAt) > new Date() ? s : null;
    } catch {
      return null;
    }
  }
}

/** Route guard: logged in, and (optionally) one of the given roles. */
export const roleGuard = (...roles: UserRole[]): CanActivateFn => () => {
  const auth = inject(Auth);
  const router = inject(Router);
  const user = auth.user();
  if (!user) return router.parseUrl('/giris');
  if (roles.length && !auth.hasRole(...roles)) return router.parseUrl(Auth.homeFor(user.role));
  return true;
};

/** Adds the bearer token and turns API errors into a Turkish snackbar message. */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(Auth);
  const snack = inject(MatSnackBar);
  const token = auth.token();
  if (token) req = req.clone({ setHeaders: { Authorization: `Bearer ${token}` } });

  return next(req).pipe(catchError((err: HttpErrorResponse) => {
    if (err.status === 401 && !req.url.endsWith('/auth/login')) auth.logout();
    const message = err.status === 0 ? 'Sunucuya ulaşılamıyor.'
      : err.status === 403 ? 'Bu işlem için yetkiniz yok.'
      : err.error?.title ?? 'Bir hata oluştu.';
    snack.open(message, 'Tamam', { duration: 4000, panelClass: 'snack-error' });
    return throwError(() => err);
  }));
};
