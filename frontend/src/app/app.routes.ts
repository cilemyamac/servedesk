import { Routes } from '@angular/router';
import { roleGuard } from './core/auth';
import { Shell } from './layout/shell';

export const routes: Routes = [
  { path: 'giris', loadComponent: () => import('./pages/login').then(m => m.LoginPage), title: 'Giriş · ServeDesk' },
  {
    path: '',
    component: Shell,
    canActivate: [roleGuard()],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'masalar' },
      { path: 'masalar', canActivate: [roleGuard('Waiter', 'Cashier')], title: 'Masalar · ServeDesk',
        loadComponent: () => import('./pages/floor').then(m => m.FloorPage) },
      { path: 'masa/:tableId', canActivate: [roleGuard('Waiter', 'Cashier')], title: 'Adisyon · ServeDesk',
        loadComponent: () => import('./pages/order').then(m => m.OrderPage) },
      { path: 'mutfak', canActivate: [roleGuard('Kitchen', 'Waiter', 'Cashier')], title: 'Mutfak · ServeDesk',
        loadComponent: () => import('./pages/kitchen').then(m => m.KitchenPage) },
      { path: 'stok', canActivate: [roleGuard('Cashier')], title: 'Stok · ServeDesk',
        loadComponent: () => import('./pages/stock').then(m => m.StockPage) },
      { path: 'urunler', canActivate: [roleGuard('Admin')], title: 'Ürünler ve Reçeteler · ServeDesk',
        loadComponent: () => import('./pages/products').then(m => m.ProductsPage) },
      { path: 'gun-sonu', canActivate: [roleGuard('Cashier')], title: 'Gün Sonu · ServeDesk',
        loadComponent: () => import('./pages/report').then(m => m.ReportPage) },
    ],
  },
  { path: '**', redirectTo: '' },
];
