using Microsoft.EntityFrameworkCore;
using ServeDesk.Api.Contracts;
using ServeDesk.Api.Data;
using ServeDesk.Api.Domain;

namespace ServeDesk.Api.Services;

public class ReportService(AppDbContext db, BusinessClock clock)
{
    public async Task<DayReportDto> DayAsync(DateOnly date)
    {
        var (from, to) = clock.UtcRange(date);

        var orders = await db.Orders.AsNoTracking().Include(o => o.Items).Include(o => o.Payments)
            .Where(o => o.Status == OrderStatus.Closed && o.ClosedAt >= from && o.ClosedAt < to).ToListAsync();
        var totals = orders.Select(OrderMath.Totals).ToList();

        var payments = orders.SelectMany(o => o.Payments).ToList();
        var topProducts = orders.SelectMany(o => o.Items).Where(i => i.Status != OrderItemStatus.Cancelled)
            .GroupBy(i => i.ProductName)
            .Select(g => new ProductSalesDto(g.Key, g.Sum(i => i.Quantity),
                OrderMath.Round(g.Where(i => !i.IsComplimentary).Sum(i => i.UnitPrice * i.Quantity))))
            .OrderByDescending(p => p.Revenue).ThenByDescending(p => p.Quantity).Take(10).ToList();

        // Ingredient cost of what was sold on the bills closed today (sales minus returns), so it matches net sales.
        var itemIds = orders.SelectMany(o => o.Items).Select(i => i.Id).ToList();
        var ingredientCost = await db.StockMovements.AsNoTracking()
            .Where(m => m.OrderItemId != null && itemIds.Contains(m.OrderItemId.Value) &&
                        (m.Type == StockMovementType.Sale || m.Type == StockMovementType.SaleReturn))
            .SumAsync(m => (decimal?)(-m.Quantity * m.StockItem!.UnitCost)) ?? 0;

        var cancelled = await db.OrderItems.CountAsync(i => i.Status == OrderItemStatus.Cancelled && i.CreatedAt >= from && i.CreatedAt < to);
        var openOrders = await db.Orders.CountAsync(o => o.Status == OrderStatus.Open);
        var critical = (await db.StockItems.AsNoTracking().Where(s => s.Quantity <= s.CriticalLevel).OrderBy(s => s.Name).ToListAsync())
            .Select(StockService.ToDto).ToList();

        var closure = await db.DayClosures.AsNoTracking().FirstOrDefaultAsync(d => d.BusinessDate == date);
        string? closedBy = closure is null ? null
            : await db.Users.Where(u => u.Id == closure.ClosedByUserId).Select(u => u.FullName).FirstOrDefaultAsync();

        return new DayReportDto(date, orders.Count, openOrders,
            totals.Sum(t => t.Subtotal), totals.Sum(t => t.Discount), totals.Sum(t => t.Complimentary), totals.Sum(t => t.Total),
            payments.Where(p => p.Method == PaymentMethod.Cash).Sum(p => p.Amount),
            payments.Where(p => p.Method == PaymentMethod.Card).Sum(p => p.Amount),
            OrderMath.Round(ingredientCost), cancelled, topProducts, critical, closure?.ClosedAt, closedBy);
    }

    /// <summary>Freezes the day's figures. Every table must be settled first.</summary>
    public async Task<DayReportDto> CloseDayAsync(DateOnly date, int userId)
    {
        if (date > clock.Today) throw new DomainException("Gelecek bir gün kapatılamaz.");
        if (await db.DayClosures.AnyAsync(d => d.BusinessDate == date)) throw new DomainException("Bu gün zaten kapatılmış.");
        var report = await DayAsync(date);
        if (report.OpenOrderCount > 0)
            throw new DomainException($"Açık {report.OpenOrderCount} masa var. Gün sonundan önce hepsinin hesabı kapatılmalı.");

        db.DayClosures.Add(new DayClosure
        {
            BusinessDate = date, ClosedByUserId = userId, OrderCount = report.OrderCount, GrossSales = report.GrossSales,
            DiscountTotal = report.DiscountTotal, ComplimentaryTotal = report.ComplimentaryTotal, NetSales = report.NetSales,
            CashTotal = report.CashTotal, CardTotal = report.CardTotal,
        });
        await db.SaveChangesAsync();
        return await DayAsync(date);
    }
}

/// <summary>The restaurant's local calendar (Europe/Istanbul by default), used for "today" and day-end.</summary>
public class BusinessClock(IConfiguration config)
{
    readonly TimeZoneInfo _zone = TimeZoneInfo.FindSystemTimeZoneById(config["Business:TimeZone"] ?? "Europe/Istanbul");

    public DateOnly Today => DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, _zone));

    public (DateTime FromUtc, DateTime ToUtc) UtcRange(DateOnly date)
    {
        var start = date.ToDateTime(TimeOnly.MinValue, DateTimeKind.Unspecified);
        return (TimeZoneInfo.ConvertTimeToUtc(start, _zone), TimeZoneInfo.ConvertTimeToUtc(start.AddDays(1), _zone));
    }
}
