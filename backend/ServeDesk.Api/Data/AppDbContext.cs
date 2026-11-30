using Microsoft.EntityFrameworkCore;
using ServeDesk.Api.Domain;

namespace ServeDesk.Api.Data;

public class AppDbContext(DbContextOptions<AppDbContext> options) : DbContext(options)
{
    public DbSet<User> Users => Set<User>();
    public DbSet<Area> Areas => Set<Area>();
    public DbSet<DiningTable> Tables => Set<DiningTable>();
    public DbSet<Category> Categories => Set<Category>();
    public DbSet<Product> Products => Set<Product>();
    public DbSet<StockItem> StockItems => Set<StockItem>();
    public DbSet<RecipeItem> RecipeItems => Set<RecipeItem>();
    public DbSet<StockMovement> StockMovements => Set<StockMovement>();
    public DbSet<Order> Orders => Set<Order>();
    public DbSet<OrderItem> OrderItems => Set<OrderItem>();
    public DbSet<Payment> Payments => Set<Payment>();
    public DbSet<DayClosure> DayClosures => Set<DayClosure>();

    protected override void ConfigureConventions(ModelConfigurationBuilder b)
    {
        b.Properties<decimal>().HavePrecision(18, 2);
        // Everything is stored in UTC; mark it as such on the way out so JSON carries the "Z".
        b.Properties<DateTime>().HaveConversion<UtcConverter>();
    }

    class UtcConverter() : Microsoft.EntityFrameworkCore.Storage.ValueConversion.ValueConverter<DateTime, DateTime>(
        v => v.Kind == DateTimeKind.Utc ? v : v.ToUniversalTime(),
        v => DateTime.SpecifyKind(v, DateTimeKind.Utc));

    protected override void OnModelCreating(ModelBuilder m)
    {
        m.Entity<User>().HasIndex(u => u.Username).IsUnique();
        m.Entity<User>().Property(u => u.Username).HasMaxLength(50);
        m.Entity<User>().Property(u => u.FullName).HasMaxLength(100);

        m.Entity<Area>().Property(a => a.Name).HasMaxLength(50);
        m.Entity<DiningTable>().Property(t => t.Name).HasMaxLength(30);
        m.Entity<Category>().Property(c => c.Name).HasMaxLength(50);
        m.Entity<Category>().Property(c => c.Color).HasMaxLength(9);
        m.Entity<Product>().Property(p => p.Name).HasMaxLength(100);
        m.Entity<StockItem>().Property(s => s.Name).HasMaxLength(100);
        m.Entity<StockItem>().Property(s => s.Quantity).HasPrecision(18, 3);
        m.Entity<StockItem>().Property(s => s.CriticalLevel).HasPrecision(18, 3);
        m.Entity<StockItem>().Property(s => s.UnitCost).HasPrecision(18, 4);
        m.Entity<RecipeItem>().Property(r => r.Quantity).HasPrecision(18, 3);
        m.Entity<RecipeItem>().HasIndex(r => new { r.ProductId, r.StockItemId }).IsUnique();
        m.Entity<StockMovement>().Property(s => s.Quantity).HasPrecision(18, 3);
        m.Entity<StockMovement>().Property(s => s.Note).HasMaxLength(200);
        m.Entity<StockMovement>().HasIndex(s => s.CreatedAt);

        m.Entity<Order>().HasIndex(o => new { o.TableId, o.Status });
        m.Entity<Order>().HasIndex(o => o.ClosedAt);
        m.Entity<Order>().HasOne(o => o.OpenedBy).WithMany().HasForeignKey(o => o.OpenedByUserId).OnDelete(DeleteBehavior.Restrict);
        m.Entity<Order>().HasOne(o => o.Table).WithMany().OnDelete(DeleteBehavior.Restrict);
        m.Entity<OrderItem>().Property(i => i.ProductName).HasMaxLength(100);
        m.Entity<OrderItem>().Property(i => i.Note).HasMaxLength(200);
        m.Entity<OrderItem>().HasIndex(i => i.Status);
        m.Entity<OrderItem>().HasOne(i => i.Product).WithMany().OnDelete(DeleteBehavior.Restrict);
        m.Entity<DayClosure>().HasIndex(d => d.BusinessDate).IsUnique();

        // Audit columns: who did it. Real foreign keys, but deleting a user must never erase history.
        m.Entity<OrderItem>().HasOne<User>().WithMany().HasForeignKey(i => i.CreatedByUserId).OnDelete(DeleteBehavior.Restrict);
        m.Entity<Payment>().HasOne<User>().WithMany().HasForeignKey(p => p.UserId).OnDelete(DeleteBehavior.Restrict);
        m.Entity<StockMovement>().HasOne<User>().WithMany().HasForeignKey(s => s.UserId).OnDelete(DeleteBehavior.Restrict);
        m.Entity<DayClosure>().HasOne<User>().WithMany().HasForeignKey(d => d.ClosedByUserId).OnDelete(DeleteBehavior.Restrict);
    }
}
