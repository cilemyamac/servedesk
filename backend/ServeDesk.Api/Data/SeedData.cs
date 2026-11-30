using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using ServeDesk.Api.Domain;

namespace ServeDesk.Api.Data;

/// <summary>Demo data for a small café-restaurant. Runs only when the database is empty.</summary>
public static class SeedData
{
    public static async Task EnsureSeededAsync(AppDbContext db, IPasswordHasher<User> hasher)
    {
        if (await db.Users.AnyAsync()) return;

        // Demo accounts, documented in the README. Not for production use.
        User NewUser(string username, string fullName, UserRole role, string password)
        {
            var u = new User { Username = username, FullName = fullName, Role = role };
            u.PasswordHash = hasher.HashPassword(u, password);
            return u;
        }
        db.Users.AddRange(
            NewUser("yonetici", "Deniz Aksoy", UserRole.Admin, "demo1234"),
            NewUser("garson", "Ece Kaya", UserRole.Waiter, "demo1234"),
            NewUser("mutfak", "Murat Şef", UserRole.Kitchen, "demo1234"),
            NewUser("kasa", "Selin Demir", UserRole.Cashier, "demo1234"));

        var salon = new Area { Name = "Salon", SortOrder = 1 };
        var bahce = new Area { Name = "Bahçe", SortOrder = 2 };
        for (var i = 1; i <= 8; i++) salon.Tables.Add(new DiningTable { Name = $"S{i}", Seats = i % 3 == 0 ? 6 : 4, SortOrder = i });
        for (var i = 1; i <= 6; i++) bahce.Tables.Add(new DiningTable { Name = $"B{i}", Seats = 2, SortOrder = i });
        db.Areas.AddRange(salon, bahce);

        StockItem S(string name, StockUnit unit, decimal qty, decimal critical, decimal cost) =>
            new() { Name = name, Unit = unit, Quantity = qty, CriticalLevel = critical, UnitCost = cost };
        var coffee = S("Espresso çekirdeği", StockUnit.Gram, 5000, 1000, 0.90m);
        var turkishCoffee = S("Türk kahvesi", StockUnit.Gram, 2000, 400, 0.70m);
        var tea = S("Siyah çay", StockUnit.Gram, 3000, 500, 0.40m);
        var milk = S("Süt", StockUnit.Milliliter, 20000, 5000, 0.04m);
        var cola = S("Kola (şişe)", StockUnit.Piece, 48, 12, 25m);
        var water = S("Su (şişe)", StockUnit.Piece, 60, 12, 5m);
        var lemon = S("Limon", StockUnit.Piece, 30, 10, 4m);
        var patty = S("Hamburger köftesi", StockUnit.Piece, 40, 10, 60m);
        var bun = S("Hamburger ekmeği", StockUnit.Piece, 40, 10, 8m);
        var cheese = S("Kaşar peyniri", StockUnit.Gram, 3000, 600, 0.45m);
        var chicken = S("Tavuk göğsü", StockUnit.Gram, 8000, 1500, 0.30m);
        var potato = S("Patates", StockUnit.Gram, 10000, 2000, 0.04m);
        var lettuce = S("Marul", StockUnit.Gram, 2000, 400, 0.06m);
        var toastBread = S("Tost ekmeği (dilim)", StockUnit.Piece, 40, 10, 3m);
        var egg = S("Yumurta", StockUnit.Piece, 60, 15, 4m);
        var cheesecake = S("Cheesecake (dilim)", StockUnit.Piece, 12, 4, 45m);
        db.StockItems.AddRange(coffee, turkishCoffee, tea, milk, cola, water, lemon, patty, bun, cheese, chicken,
            potato, lettuce, toastBread, egg, cheesecake);

        Product P(string name, decimal price, bool kitchen, params (StockItem item, decimal qty)[] recipe)
        {
            var p = new Product { Name = name, Price = price, SendToKitchen = kitchen };
            foreach (var (item, qty) in recipe) p.Recipe.Add(new RecipeItem { StockItem = item, Quantity = qty });
            return p;
        }

        var hot = new Category { Name = "Sıcak İçecekler", Color = "#C9824A", SortOrder = 1 };
        hot.Products.AddRange([
            P("Espresso", 90, true, (coffee, 18)),
            P("Americano", 110, true, (coffee, 18)),
            P("Latte", 130, true, (coffee, 18), (milk, 200)),
            P("Cappuccino", 130, true, (coffee, 18), (milk, 150)),
            P("Türk Kahvesi", 100, true, (turkishCoffee, 7)),
            P("Çay", 40, true, (tea, 3)),
        ]);
        var cold = new Category { Name = "Soğuk İçecekler", Color = "#4A9FC9", SortOrder = 2 };
        cold.Products.AddRange([
            P("Kola", 80, false, (cola, 1)),
            P("Su", 30, false, (water, 1)),
            P("Ev Yapımı Limonata", 110, true, (lemon, 2)),
        ]);
        var mains = new Category { Name = "Ana Yemekler", Color = "#E0785A", SortOrder = 3 };
        mains.Products.AddRange([
            P("Hamburger", 380, true, (patty, 1), (bun, 1), (lettuce, 20), (potato, 150)),
            P("Cheeseburger", 420, true, (patty, 1), (bun, 1), (cheese, 30), (lettuce, 20), (potato, 150)),
            P("Izgara Tavuk", 360, true, (chicken, 200), (potato, 150), (lettuce, 30)),
        ]);
        var snacks = new Category { Name = "Atıştırmalıklar", Color = "#8FB35A", SortOrder = 4 };
        snacks.Products.AddRange([
            P("Patates Kızartması", 150, true, (potato, 250)),
            P("Kaşarlı Tost", 180, true, (toastBread, 2), (cheese, 60)),
            P("Menemen", 220, true, (egg, 3)),
        ]);
        var desserts = new Category { Name = "Tatlılar", Color = "#B36AA8", SortOrder = 5 };
        desserts.Products.AddRange([
            P("Cheesecake", 200, true, (cheesecake, 1)),
        ]);
        db.Categories.AddRange(hot, cold, mains, snacks, desserts);

        await db.SaveChangesAsync();
    }
}
