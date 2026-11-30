# ServeDesk

**Restaurant & café point of sale: orders, live kitchen display, split payments and recipe-based stock, in one app.**

[English](#english) · [Türkçe](#türkçe)

![ServeDesk floor plan](docs/screenshots/floor.jpg)

---

## English

ServeDesk is a full-stack POS system for small restaurants and cafés. Waiters take orders on a touch screen, the kitchen
sees them instantly on a live display, the cashier splits the bill however the guests want, and every sale deducts its
ingredients from stock automatically. The interface is in Turkish and is built for touch screens.

> Portfolio project. Built to show a realistic business domain end to end with C#, Angular and SQL Server.

### Features

| Area | What it does |
|------|--------------|
| **Floor plan** | Tables by area (Salon, Garden) with open balance, elapsed time and a "ready in kitchen" alert. Updates live. |
| **Touch ordering** | Category tabs, product search, quantities and per-line kitchen notes ("no onions"). Shows portions left from stock. |
| **Kitchen display (KDS)** | Tickets per table, tap to move a line *New → Preparing → Ready*, colour-coded waiting time, sound on new orders. |
| **Payments** | Cash (with change calculation) or card. Pay the whole bill, **split by selected items**, or **split equally** between N guests. |
| **Bill operations** | Complimentary items, percentage or fixed discount, cancel lines, **move selected items or the whole table** (merges into an occupied table). |
| **Stock & recipes** | Each product has a recipe. Selling a latte deducts 18 g coffee and 200 ml milk. Purchases (weighted average cost), waste and stock counts. Critical-level alerts. |
| **Day-end report** | Net sales, cash/card split, discounts, complimentary total, ingredient cost and gross profit, best sellers, critical stock. Closing the day is blocked while tables are open. |
| **Roles** | Admin, Waiter, Kitchen, Cashier. Discounts, complimentary items and payments are cashier/admin only, enforced on the server. |

### Screenshots

| Order screen | Split by items |
|---|---|
| ![Order](docs/screenshots/order.jpg) | ![Split payment](docs/screenshots/split-payment.jpg) |
| **Kitchen display** | **Stock** |
| ![Kitchen](docs/screenshots/kitchen.jpg) | ![Stock](docs/screenshots/stock.jpg) |
| **Recipes and margins** | **Day-end report** |
| ![Recipes](docs/screenshots/recipes.jpg) | ![Day end](docs/screenshots/day-end.jpg) |

### Tech stack

- **Backend:** C# / ASP.NET Core 10 (Web API, controllers), Entity Framework Core 10, SQL Server
- **Realtime:** SignalR (kitchen display and floor plan update without refreshing)
- **Auth:** JWT bearer tokens, role-based authorization, ASP.NET Core Identity password hashing
- **Frontend:** Angular 22 (standalone components, signals, zoneless), Angular Material (dialogs, snackbars)
- **Tests:** xUnit (domain rules), Vitest (client-side money helpers), plus an end-to-end API scenario run during development

### Architecture

```mermaid
flowchart LR
  W[Waiter / Cashier<br/>Angular] -- REST /api --> API[ASP.NET Core API]
  K[Kitchen display<br/>Angular] -- REST /api --> API
  API -- EF Core --> DB[(SQL Server)]
  API -- "SignalR /hubs/orders<br/>orderChanged, stockChanged" --> W
  API -- SignalR --> K
```

The hub only pushes *"something changed"* events. Each screen then re-fetches what it shows, so the REST API stays
the single source of truth and a reconnecting client never ends up with stale state.

```
backend/
  ServeDesk.Api/
    Domain/        Entities and pure business rules (OrderMath, ItemStatusRules, StockMath)
    Data/          DbContext, migrations, demo seed data
    Services/      Order, stock, catalog, report and auth use cases
    Controllers/   Thin HTTP layer
    Hubs/          SignalR hub and notifier
  ServeDesk.Tests/ xUnit tests for the domain rules
frontend/
  src/app/core/    API client, auth + interceptor, SignalR service, models
  src/app/pages/   Floor, order, payment/move/discount dialogs, kitchen, stock, products, day-end
```

### Business rules worth a look

- **Split by items with a discount:** the order-level discount is spread proportionally, so every guest gets the same
  percentage off. Subtotal 680 ₺ with 10% off = 612 ₺; one latte (130 ₺) pays 130 × 612 / 680 = **117 ₺**.
- **Equal split never loses a kuruş:** 100 ₺ / 3 = 33.34 + 33.33 + 33.33.
- **Cancelling returns stock only if the kitchen has not started.** Once a line is *Preparing*, its ingredients are waste.
- **Stock may go negative** so a sale is never blocked at the till; stock changes use an atomic SQL update so two tills
  cannot overwrite each other.
- **Prices are copied onto order lines**, so changing the menu never rewrites past bills.

See [`Domain/OrderMath.cs`](backend/ServeDesk.Api/Domain/OrderMath.cs) and its tests.

### Getting started

**Requirements:** .NET 10 SDK, Node.js 22.22+ / 24.15+ / 26, SQL Server (Express or LocalDB).

```bash
# 1. API (creates the database and demo data on first run)
cd backend/ServeDesk.Api
dotnet run
# → http://localhost:5080  (API reference in development: http://localhost:5080/scalar)

# 2. Web app (in a second terminal)
cd frontend
npm install
npm start
# → http://localhost:4200
```

The connection string in `backend/ServeDesk.Api/appsettings.json` points to `.\SQLEXPRESS` with Windows authentication.
For LocalDB use `Server=(localdb)\\MSSQLLocalDB;Database=ServeDesk;Trusted_Connection=True`.

In development the JWT signing key is generated randomly at start-up, so no secret is stored in the repository.
Outside development set `Jwt__Key` as an environment variable (or with `dotnet user-secrets`).

**Demo accounts** (password `demo1234` for all, also one-click buttons on the login screen):

| Username | Role |
|----------|------|
| `garson` | Waiter |
| `mutfak` | Kitchen |
| `kasa` | Cashier |
| `yonetici` | Admin |

### Tests

```bash
dotnet test ServeDesk.slnx          # 28 xUnit tests
cd frontend && npx ng test --watch=false
```

### Possible next steps

Shift / cash drawer management, house accounts, receipt printing (ESC/POS), a guest-facing order kiosk, Docker setup.

---

## Türkçe

ServeDesk, küçük restoran ve kafeler için bir POS (satış noktası) sistemidir. Garson siparişi dokunmatik ekrandan alır,
mutfak siparişi canlı mutfak ekranında anında görür, kasiyer hesabı misafirler nasıl isterse öyle böler, her satış da
reçetesindeki malzemeleri stoktan otomatik düşer.

> Portföy projesi. Gerçekçi bir iş alanını C#, Angular ve SQL Server ile baştan sona göstermek için yapıldı.

### Özellikler

- **Masa planı:** Bölgelere göre masalar (Salon, Bahçe), açık hesap tutarı, geçen süre ve "mutfakta hazır" uyarısı. Canlı güncellenir.
- **Dokunmatik sipariş:** Kategori sekmeleri, ürün arama, adet ve satır notu ("soğansız"). Stoktan kalan porsiyon sayısını gösterir.
- **Mutfak ekranı (KDS):** Masa başına fiş, dokunarak *Yeni → Hazırlanıyor → Hazır*, bekleme süresine göre renk, yeni siparişte ses.
- **Ödeme:** Nakit (para üstü hesabı) ya da kredi kartı. Tamamı, **ürün seçerek bölme** ya da **N kişiye eşit bölme**.
- **Adisyon işlemleri:** İkram, yüzde ya da tutar indirim, satır iptali, **seçili ürünleri ya da tüm masayı taşıma** (dolu masaya taşınırsa birleşir).
- **Stok ve reçete:** Her ürünün reçetesi var. Bir latte satılınca stoktan 18 g kahve ve 200 ml süt düşer. Alım (ağırlıklı ortalama maliyet), zayi ve sayım. Kritik seviye uyarısı.
- **Gün sonu:** Net satış, nakit ve kart dağılımı, indirim, ikram, malzeme maliyeti ve brüt kar, en çok satanlar, kritik stok. Açık masa varken gün kapatılamaz.
- **Roller:** Yönetici, Garson, Mutfak, Kasiyer. İndirim, ikram ve ödeme yalnız kasiyer ve yöneticide; kontrol sunucuda yapılır.

### Kurulum

**Gerekenler:** .NET 10 SDK, Node.js (22.22+, 24.15+ ya da 26), SQL Server (Express ya da LocalDB).

```bash
# 1. API (ilk çalıştırmada veritabanını ve demo verisini kendisi kurar)
cd backend/ServeDesk.Api
dotnet run

# 2. Web uygulaması (ikinci terminalde)
cd frontend
npm install
npm start
# → http://localhost:4200
```

**Demo hesapları:** `garson`, `mutfak`, `kasa`, `yonetici`. Hepsinin şifresi `demo1234`. Giriş ekranında tek tıkla giriş düğmeleri de var.

### Öne çıkan iş kuralları

- **İndirimli hesapta ürün seçerek bölme:** İndirim seçilen ürünlere oranla dağıtılır. 680 ₺ hesapta %10 indirim = 612 ₺; tek latte (130 ₺) 130 × 612 / 680 = **117 ₺** öder.
- **Eşit bölmede kuruş kaybolmaz:** 100 ₺ / 3 = 33,34 + 33,33 + 33,33.
- **İptalde stok yalnız mutfak başlamadıysa geri döner.** Hazırlanmaya başlanan ürünün malzemesi zayi sayılır.
- **Fiyat adisyon satırına kopyalanır,** menü değişse de eski hesaplar değişmez.

---

Built by **Çilem Yamaç** · [LinkedIn](https://www.linkedin.com/in/cilemyamac)
