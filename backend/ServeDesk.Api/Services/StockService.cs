using Microsoft.EntityFrameworkCore;
using ServeDesk.Api.Contracts;
using ServeDesk.Api.Data;
using ServeDesk.Api.Domain;
using ServeDesk.Api.Hubs;

namespace ServeDesk.Api.Services;

public class StockService(AppDbContext db, IRealtimeNotifier notifier)
{
    /// <summary>Removes the ingredients of <paramref name="quantity"/> portions. Stock may go negative: a sale is never blocked.</summary>
    public Task ConsumeAsync(IEnumerable<RecipeItem> recipe, int quantity, int orderItemId, int userId) =>
        ApplyAsync(recipe, -quantity, StockMovementType.Sale, orderItemId, userId);

    public Task ReturnAsync(IEnumerable<RecipeItem> recipe, int quantity, int orderItemId, int userId) =>
        ApplyAsync(recipe, quantity, StockMovementType.SaleReturn, orderItemId, userId);

    async Task ApplyAsync(IEnumerable<RecipeItem> recipe, int signedPortions, StockMovementType type, int orderItemId, int userId)
    {
        foreach (var (stockItemId, amount) in StockMath.Consumption(recipe, signedPortions))
        {
            // Atomic SQL "SET Quantity = Quantity + x" so two tills selling at once can't overwrite each other.
            await db.StockItems.Where(s => s.Id == stockItemId)
                .ExecuteUpdateAsync(s => s.SetProperty(x => x.Quantity, x => x.Quantity + amount));
            db.StockMovements.Add(new StockMovement
            {
                StockItemId = stockItemId, Quantity = amount, Type = type, OrderItemId = orderItemId, UserId = userId,
            });
        }
        await db.SaveChangesAsync();
    }

    public async Task<IReadOnlyList<StockItemDto>> ListAsync() =>
        (await db.StockItems.AsNoTracking().OrderBy(s => s.Name).ToListAsync()).Select(ToDto).ToList();

    public async Task<StockItemDto> CreateAsync(SaveStockItemRequest r)
    {
        Validate(r);
        var item = new StockItem { Name = r.Name.Trim(), Unit = r.Unit, CriticalLevel = r.CriticalLevel, UnitCost = r.UnitCost };
        db.StockItems.Add(item);
        await db.SaveChangesAsync();
        return ToDto(item);
    }

    public async Task<StockItemDto> UpdateAsync(int id, SaveStockItemRequest r)
    {
        Validate(r);
        var item = await db.StockItems.FindAsync(id) ?? throw new NotFoundException("Stok kalemi bulunamadı.");
        item.Name = r.Name.Trim();
        item.Unit = r.Unit;
        item.CriticalLevel = r.CriticalLevel;
        item.UnitCost = r.UnitCost;
        await db.SaveChangesAsync();
        return ToDto(item);
    }

    /// <summary>
    /// Purchase: adds stock (and averages the unit cost). Waste: removes stock.
    /// Adjustment: Quantity is the physically counted amount; the difference is recorded.
    /// </summary>
    public async Task<StockItemDto> AddEntryAsync(int id, StockEntryRequest r, int userId)
    {
        var item = await db.StockItems.FindAsync(id) ?? throw new NotFoundException("Stok kalemi bulunamadı.");
        if (r.Quantity < 0) throw new DomainException("Miktar negatif olamaz.");

        decimal change = r.Type switch
        {
            StockMovementType.Purchase => r.Quantity,
            StockMovementType.Waste => -r.Quantity,
            StockMovementType.Adjustment => r.Quantity - item.Quantity,
            _ => throw new DomainException("Bu hareket türü elle girilemez."),
        };
        if (r.Type != StockMovementType.Adjustment && r.Quantity == 0) throw new DomainException("Miktar sıfırdan büyük olmalı.");

        if (r.Type == StockMovementType.Purchase && r.UnitCost is { } cost && cost >= 0)
            item.UnitCost = WeightedAverageCost(Math.Max(0, item.Quantity), item.UnitCost, r.Quantity, cost);

        item.Quantity += change;
        db.StockMovements.Add(new StockMovement
        {
            StockItemId = id, Quantity = change, Type = r.Type, UserId = userId,
            Note = string.IsNullOrWhiteSpace(r.Note) ? null : r.Note.Trim(),
        });
        await db.SaveChangesAsync();
        await notifier.StockChangedAsync();
        return ToDto(item);
    }

    public static decimal WeightedAverageCost(decimal currentQty, decimal currentCost, decimal addedQty, decimal addedCost)
    {
        var total = currentQty + addedQty;
        return total <= 0 ? addedCost : Math.Round((currentQty * currentCost + addedQty * addedCost) / total, 4);
    }

    public async Task<IReadOnlyList<StockMovementDto>> MovementsAsync(int? stockItemId, int take)
    {
        var q = db.StockMovements.AsNoTracking().AsQueryable();
        if (stockItemId is { } sid) q = q.Where(m => m.StockItemId == sid);
        return await (from m in q
                      join u in db.Users on m.UserId equals u.Id
                      orderby m.CreatedAt descending, m.Id descending
                      select new StockMovementDto(m.Id, m.StockItemId, m.StockItem!.Name, m.StockItem.Unit, m.Quantity,
                          m.Type, m.Note, u.FullName, m.CreatedAt))
            .Take(Math.Clamp(take, 1, 500)).ToListAsync();
    }

    static void Validate(SaveStockItemRequest r)
    {
        if (string.IsNullOrWhiteSpace(r.Name)) throw new DomainException("Ad boş olamaz.");
        if (r.CriticalLevel < 0 || r.UnitCost < 0) throw new DomainException("Değerler negatif olamaz.");
    }

    public static StockItemDto ToDto(StockItem s) =>
        new(s.Id, s.Name, s.Unit, s.Quantity, s.CriticalLevel, s.UnitCost, s.Quantity <= s.CriticalLevel);
}
