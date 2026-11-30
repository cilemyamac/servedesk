using Microsoft.EntityFrameworkCore;
using ServeDesk.Api.Contracts;
using ServeDesk.Api.Data;
using ServeDesk.Api.Domain;

namespace ServeDesk.Api.Services;

/// <summary>Floor plan, menu and product/recipe management.</summary>
public class CatalogService(AppDbContext db)
{
    public async Task<IReadOnlyList<FloorAreaDto>> FloorAsync()
    {
        var areas = await db.Areas.AsNoTracking().Include(a => a.Tables).OrderBy(a => a.SortOrder).ToListAsync();
        var open = await db.Orders.AsNoTracking().Include(o => o.Items).Include(o => o.Payments).Include(o => o.OpenedBy)
            .Where(o => o.Status == OrderStatus.Open).ToDictionaryAsync(o => o.TableId);

        return areas.Select(a => new FloorAreaDto(a.Id, a.Name, a.Tables.OrderBy(t => t.SortOrder).Select(t =>
        {
            if (!open.TryGetValue(t.Id, out var o)) return new FloorTableDto(t.Id, t.Name, t.Seats, null, null, null, null, 0, 0);
            var active = o.Items.Where(i => i.Status != OrderItemStatus.Cancelled).ToList();
            return new FloorTableDto(t.Id, t.Name, t.Seats, o.Id, OrderMath.Totals(o).Remaining, o.OpenedAt, o.OpenedBy?.FullName,
                active.Sum(i => i.Quantity), active.Where(i => i.Status == OrderItemStatus.Ready).Sum(i => i.Quantity));
        }).ToList())).ToList();
    }

    public async Task<IReadOnlyList<MenuCategoryDto>> MenuAsync()
    {
        var categories = await db.Categories.AsNoTracking()
            .Include(c => c.Products.Where(p => p.IsActive)).ThenInclude(p => p.Recipe).ThenInclude(r => r.StockItem)
            .OrderBy(c => c.SortOrder).ToListAsync();
        return categories.Select(c => new MenuCategoryDto(c.Id, c.Name, c.Color, c.Products.OrderBy(p => p.Name)
            .Select(p => new MenuProductDto(p.Id, p.Name, p.Price, p.SendToKitchen,
                p.Recipe.Count == 0 ? null : StockMath.PortionsAvailable(p.Recipe))).ToList())).ToList();
    }

    public async Task<IReadOnlyList<CategoryDto>> CategoriesAsync() =>
        await db.Categories.AsNoTracking().OrderBy(c => c.SortOrder).Select(c => new CategoryDto(c.Id, c.Name, c.Color)).ToListAsync();

    public async Task<IReadOnlyList<ProductAdminDto>> ProductsAsync()
    {
        var products = await ProductQuery().AsNoTracking().OrderBy(p => p.Category!.SortOrder).ThenBy(p => p.Name).ToListAsync();
        return products.Select(ToAdminDto).ToList();
    }

    public async Task<ProductAdminDto> CreateProductAsync(SaveProductRequest r)
    {
        await ValidateAsync(r);
        var p = new Product { Name = r.Name.Trim() };
        Apply(p, r);
        db.Products.Add(p);
        await db.SaveChangesAsync();
        return ToAdminDto(await ProductQuery().FirstAsync(x => x.Id == p.Id));
    }

    public async Task<ProductAdminDto> UpdateProductAsync(int id, SaveProductRequest r)
    {
        await ValidateAsync(r);
        var p = await db.Products.Include(x => x.Recipe).FirstOrDefaultAsync(x => x.Id == id)
                ?? throw new NotFoundException("Ürün bulunamadı.");
        db.RecipeItems.RemoveRange(p.Recipe);
        p.Recipe.Clear();
        Apply(p, r);
        await db.SaveChangesAsync();
        return ToAdminDto(await ProductQuery().FirstAsync(x => x.Id == id));
    }

    static void Apply(Product p, SaveProductRequest r)
    {
        p.Name = r.Name.Trim();
        p.CategoryId = r.CategoryId;
        p.Price = OrderMath.Round(r.Price);
        p.IsActive = r.IsActive;
        p.SendToKitchen = r.SendToKitchen;
        foreach (var line in r.Recipe) p.Recipe.Add(new RecipeItem { StockItemId = line.StockItemId, Quantity = line.Quantity });
    }

    async Task ValidateAsync(SaveProductRequest r)
    {
        if (string.IsNullOrWhiteSpace(r.Name)) throw new DomainException("Ürün adı boş olamaz.");
        if (r.Price < 0) throw new DomainException("Fiyat negatif olamaz.");
        if (!await db.Categories.AnyAsync(c => c.Id == r.CategoryId)) throw new DomainException("Kategori bulunamadı.");
        if (r.Recipe.Any(l => l.Quantity <= 0)) throw new DomainException("Reçete miktarları sıfırdan büyük olmalı.");
        if (r.Recipe.Select(l => l.StockItemId).Distinct().Count() != r.Recipe.Count)
            throw new DomainException("Reçetede aynı malzeme iki kez var.");
        var ids = r.Recipe.Select(l => l.StockItemId).ToList();
        if (await db.StockItems.CountAsync(s => ids.Contains(s.Id)) != ids.Count) throw new DomainException("Reçetede bilinmeyen malzeme var.");
    }

    IQueryable<Product> ProductQuery() => db.Products.Include(p => p.Category).Include(p => p.Recipe).ThenInclude(r => r.StockItem);

    static ProductAdminDto ToAdminDto(Product p) => new(p.Id, p.Name, p.CategoryId, p.Category?.Name ?? "", p.Price, p.IsActive,
        p.SendToKitchen, StockMath.PortionCost(p.Recipe),
        p.Recipe.Select(r => new RecipeLineDto(r.StockItemId, r.StockItem?.Name ?? "", r.StockItem?.Unit ?? StockUnit.Piece, r.Quantity)).ToList());
}
