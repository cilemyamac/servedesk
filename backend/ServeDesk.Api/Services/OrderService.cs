using Microsoft.EntityFrameworkCore;
using ServeDesk.Api.Contracts;
using ServeDesk.Api.Data;
using ServeDesk.Api.Domain;
using ServeDesk.Api.Hubs;

namespace ServeDesk.Api.Services;

public class OrderService(AppDbContext db, StockService stock, IRealtimeNotifier notifier)
{
    IQueryable<Order> OrdersWithDetails => db.Orders
        .Include(o => o.Items).Include(o => o.Payments).Include(o => o.Table).Include(o => o.OpenedBy);

    public async Task<OrderDto> GetAsync(int orderId) => ToDto(await LoadAsync(orderId));

    public async Task<OrderDto?> GetOpenForTableAsync(int tableId)
    {
        var order = await OrdersWithDetails.FirstOrDefaultAsync(o => o.TableId == tableId && o.Status == OrderStatus.Open);
        return order is null ? null : ToDto(order);
    }

    /// <summary>Adds lines to the table's open order (opening one if needed) and deducts recipe ingredients.</summary>
    public async Task<OrderDto> AddItemsAsync(int tableId, AddItemsRequest request, int userId)
    {
        if (request.Items is not { Count: > 0 }) throw new DomainException("Sipariş boş.");
        if (request.Items.Any(i => i.Quantity is < 1 or > 99)) throw new DomainException("Adet 1 ile 99 arasında olmalı.");
        if (!await db.Tables.AnyAsync(t => t.Id == tableId)) throw new NotFoundException("Masa bulunamadı.");

        var productIds = request.Items.Select(i => i.ProductId).Distinct().ToList();
        var products = await db.Products.Include(p => p.Recipe)
            .Where(p => productIds.Contains(p.Id) && p.IsActive).ToDictionaryAsync(p => p.Id);
        if (products.Count != productIds.Count) throw new DomainException("Menüde olmayan bir ürün seçildi.");

        await using var tx = await db.Database.BeginTransactionAsync();
        var order = await OpenOrderForTableAsync(tableId, userId);

        var added = request.Items.Select(i =>
        {
            var p = products[i.ProductId];
            return new OrderItem
            {
                ProductId = p.Id, ProductName = p.Name, UnitPrice = p.Price, Quantity = i.Quantity,
                Note = string.IsNullOrWhiteSpace(i.Note) ? null : i.Note.Trim(),
                SendToKitchen = p.SendToKitchen,
                Status = p.SendToKitchen ? OrderItemStatus.New : OrderItemStatus.Served,
                CreatedByUserId = userId,
            };
        }).ToList();
        order.Items.AddRange(added);
        await db.SaveChangesAsync();

        foreach (var item in added)
            await stock.ConsumeAsync(products[item.ProductId].Recipe, item.Quantity, item.Id, userId);

        await tx.CommitAsync();
        await notifier.OrderChangedAsync(order.Id, tableId);
        await notifier.StockChangedAsync();
        return await GetAsync(order.Id);
    }

    public async Task<OrderDto> CancelItemAsync(int orderItemId, int userId)
    {
        var item = await db.OrderItems.Include(i => i.Order).Include(i => i.Product!).ThenInclude(p => p.Recipe)
            .FirstOrDefaultAsync(i => i.Id == orderItemId) ?? throw new NotFoundException("Ürün bulunamadı.");
        EnsureOpen(item.Order!);
        if (item.PaidQuantity > 0) throw new DomainException("Ödemesi alınmış ürün iptal edilemez.");
        if (!ItemStatusRules.CanCancel(item.Status))
            throw new DomainException("Hazırlanmış ya da servis edilmiş ürün iptal edilemez.");

        await using var tx = await db.Database.BeginTransactionAsync();
        if (ItemStatusRules.RestoresStock(item.Status))
            await stock.ReturnAsync(item.Product!.Recipe, item.Quantity, item.Id, userId);
        item.Status = OrderItemStatus.Cancelled;
        await db.SaveChangesAsync();
        await CloseIfEmptyAsync(item.OrderId);
        await tx.CommitAsync();

        await notifier.OrderChangedAsync(item.OrderId, item.Order!.TableId);
        await notifier.StockChangedAsync();
        return await GetAsync(item.OrderId);
    }

    public async Task<OrderDto> SetComplimentaryAsync(int orderItemId, bool value)
    {
        var orderId = await db.OrderItems.Where(i => i.Id == orderItemId).Select(i => (int?)i.OrderId).FirstOrDefaultAsync()
                      ?? throw new NotFoundException("Ürün bulunamadı.");
        var order = await LoadAsync(orderId);
        var item = order.Items.First(i => i.Id == orderItemId);
        EnsureOpen(order);
        if (item.PaidQuantity > 0) throw new DomainException("Ödemesi alınmış ürün ikram yapılamaz.");
        if (item.Status == OrderItemStatus.Cancelled) throw new DomainException("İptal edilmiş ürün.");
        item.IsComplimentary = value;
        if (OrderMath.Totals(order).Total < order.Payments.Sum(p => p.Amount))
            throw new DomainException("Bu işlemle toplam, alınan ödemenin altına düşüyor.");
        await db.SaveChangesAsync();
        await notifier.OrderChangedAsync(order.Id, order.TableId);
        return ToDto(order);
    }

    public async Task<OrderDto> SetDiscountAsync(int orderId, DiscountRequest request)
    {
        var order = await LoadAsync(orderId);
        EnsureOpen(order);
        if (request.Value < 0) throw new DomainException("İndirim negatif olamaz.");
        if (request.Type == DiscountType.Percent && request.Value > 100) throw new DomainException("İndirim %100'ü geçemez.");

        order.DiscountType = request.Value == 0 ? DiscountType.None : request.Type;
        order.DiscountValue = order.DiscountType == DiscountType.None ? 0 : request.Value;
        if (OrderMath.Totals(order).Total < order.Payments.Sum(p => p.Amount))
            throw new DomainException("Bu indirimle toplam, alınan ödemenin altına düşüyor.");
        await db.SaveChangesAsync();
        await notifier.OrderChangedAsync(order.Id, order.TableId);
        return ToDto(order);
    }

    /// <summary>
    /// Moves lines (or the whole order) to another table. Partial quantities split the line in two.
    /// Returns the order on the target table.
    /// </summary>
    public async Task<OrderDto> MoveAsync(int orderId, MoveItemsRequest request, int userId)
    {
        var source = await LoadAsync(orderId);
        EnsureOpen(source);
        if (source.TableId == request.TargetTableId) throw new DomainException("Hedef masa aynı masa.");
        if (!await db.Tables.AnyAsync(t => t.Id == request.TargetTableId)) throw new NotFoundException("Hedef masa bulunamadı.");
        var sourceTableId = source.TableId;

        await using var tx = await db.Database.BeginTransactionAsync();
        var targetOpen = await db.Orders.Include(o => o.Items).Include(o => o.Payments)
            .FirstOrDefaultAsync(o => o.TableId == request.TargetTableId && o.Status == OrderStatus.Open);

        Order target;
        if (request.Items is not { Count: > 0 })
        {
            if (targetOpen is null)
            {
                // Whole order to an empty table: just re-point it.
                source.TableId = request.TargetTableId;
                target = source;
            }
            else
            {
                if (source.DiscountType != DiscountType.None || targetOpen.DiscountType != DiscountType.None)
                    throw new DomainException("İndirimli masalar birleştirilemez. Önce indirimi kaldırın.");
                foreach (var i in source.Items.ToList()) { source.Items.Remove(i); targetOpen.Items.Add(i); }
                foreach (var p in source.Payments.ToList()) { source.Payments.Remove(p); targetOpen.Payments.Add(p); }
                source.Status = OrderStatus.Cancelled;
                source.ClosedAt = DateTime.UtcNow;
                target = targetOpen;
            }
        }
        else
        {
            target = targetOpen ?? await OpenOrderForTableAsync(request.TargetTableId, userId);
            foreach (var move in request.Items)
            {
                var item = source.Items.FirstOrDefault(i => i.Id == move.OrderItemId)
                           ?? throw new DomainException("Taşınacak ürün bu masada değil.");
                if (item.Status == OrderItemStatus.Cancelled) throw new DomainException("İptal edilmiş ürün taşınamaz.");
                var movable = item.Quantity - item.PaidQuantity;
                if (move.Quantity < 1 || move.Quantity > movable)
                    throw new DomainException($"{item.ProductName} için en fazla {movable} adet taşınabilir.");

                if (move.Quantity == item.Quantity)
                {
                    source.Items.Remove(item);
                    target.Items.Add(item);
                }
                else
                {
                    item.Quantity -= move.Quantity;
                    target.Items.Add(new OrderItem
                    {
                        ProductId = item.ProductId, ProductName = item.ProductName, UnitPrice = item.UnitPrice,
                        Quantity = move.Quantity, Note = item.Note, Status = item.Status, SendToKitchen = item.SendToKitchen,
                        IsComplimentary = item.IsComplimentary, CreatedAt = item.CreatedAt, ReadyAt = item.ReadyAt,
                        CreatedByUserId = item.CreatedByUserId,
                    });
                }
            }
            if (OrderMath.Totals(source).Total < source.Payments.Sum(p => p.Amount))
                throw new DomainException("Taşıma sonrası kalan tutar, bu masada alınan ödemenin altına düşüyor.");
        }

        await db.SaveChangesAsync();
        if (source != target) await CloseIfEmptyAsync(source.Id);
        await tx.CommitAsync();

        await notifier.OrderChangedAsync(source.Id, sourceTableId);
        await notifier.OrderChangedAsync(target.Id, request.TargetTableId);
        return await GetAsync(target.Id);
    }

    public async Task<PayResponse> PayAsync(int orderId, PayRequest request, int userId)
    {
        var order = await LoadAsync(orderId);
        EnsureOpen(order);
        var totals = OrderMath.Totals(order);
        if (totals.Remaining <= 0) throw new DomainException("Bu masanın ödenecek tutarı yok.");

        decimal amount;
        if (request.Items is { Count: > 0 })
        {
            var selection = new List<(OrderItem, int)>();
            foreach (var sel in request.Items)
            {
                var item = order.Items.FirstOrDefault(i => i.Id == sel.OrderItemId && i.Status != OrderItemStatus.Cancelled)
                           ?? throw new DomainException("Seçilen ürün bu hesapta değil.");
                var unpaid = item.Quantity - item.PaidQuantity;
                if (sel.Quantity < 1 || sel.Quantity > unpaid)
                    throw new DomainException($"{item.ProductName} için en fazla {unpaid} adet ödenebilir.");
                selection.Add((item, sel.Quantity));
            }
            amount = Math.Min(OrderMath.AmountForItems(selection, totals.Subtotal, totals.Total), totals.Remaining);
            foreach (var (item, qty) in selection) item.PaidQuantity += qty;
        }
        else
        {
            amount = OrderMath.Round(request.Amount ?? totals.Remaining);
            if (amount <= 0) throw new DomainException("Tutar sıfırdan büyük olmalı.");
            if (amount > totals.Remaining) throw new DomainException($"Kalan tutar {totals.Remaining:0.00} ₺. Fazlası alınamaz.");
        }

        if (request.Method == PaymentMethod.Cash && request.CashGiven is { } given && given < amount)
            throw new DomainException("Verilen nakit, ödenecek tutardan az.");

        if (amount > 0)
            order.Payments.Add(new Payment { Amount = amount, Method = request.Method, UserId = userId });

        var closed = OrderMath.Totals(order).Remaining <= 0;
        if (closed)
        {
            order.Status = OrderStatus.Closed;
            order.ClosedAt = DateTime.UtcNow;
            foreach (var i in order.Items.Where(i => i.Status != OrderItemStatus.Cancelled)) i.PaidQuantity = i.Quantity;
        }
        await db.SaveChangesAsync();
        await notifier.OrderChangedAsync(order.Id, order.TableId);

        var change = request.Method == PaymentMethod.Cash && request.CashGiven is { } cash ? OrderMath.Change(amount, cash) : 0;
        return new PayResponse(ToDto(order), amount, change, closed);
    }

    // ---- Kitchen display ----

    public async Task<IReadOnlyList<KitchenTicketDto>> KitchenTicketsAsync()
    {
        var since = DateTime.UtcNow.AddHours(-12);
        var items = await db.OrderItems
            .Where(i => i.SendToKitchen && i.CreatedAt > since &&
                        (i.Status == OrderItemStatus.New || i.Status == OrderItemStatus.Preparing || i.Status == OrderItemStatus.Ready))
            .Select(i => new { i.OrderId, Table = i.Order!.Table!.Name, Waiter = i.Order.OpenedBy!.FullName, Item = i })
            .ToListAsync();

        return items.GroupBy(x => new { x.OrderId, x.Table, x.Waiter })
            .Select(g => new KitchenTicketDto(g.Key.OrderId, g.Key.Table, g.Key.Waiter, g.Min(x => x.Item.CreatedAt),
                g.OrderBy(x => x.Item.CreatedAt).Select(x => new KitchenItemDto(x.Item.Id, x.Item.ProductName,
                    x.Item.Quantity, x.Item.Note, x.Item.Status, x.Item.CreatedAt)).ToList()))
            .OrderBy(t => t.FirstItemAt).ToList();
    }

    /// <returns>The id of the order the item belongs to.</returns>
    public async Task<int> SetItemStatusAsync(int orderItemId, OrderItemStatus status)
    {
        var item = await db.OrderItems.Include(i => i.Order).FirstOrDefaultAsync(i => i.Id == orderItemId)
                   ?? throw new NotFoundException("Ürün bulunamadı.");
        if (!ItemStatusRules.CanMove(item.Status, status))
            throw new DomainException("Bu durum değişikliği yapılamaz.");
        item.Status = status;
        if (status == OrderItemStatus.Ready) item.ReadyAt = DateTime.UtcNow;
        await db.SaveChangesAsync();
        await notifier.OrderChangedAsync(item.OrderId, item.Order!.TableId);
        return item.OrderId;
    }

    // ---- helpers ----

    async Task<Order> LoadAsync(int orderId) =>
        await OrdersWithDetails.FirstOrDefaultAsync(o => o.Id == orderId) ?? throw new NotFoundException("Adisyon bulunamadı.");

    async Task<Order> OpenOrderForTableAsync(int tableId, int userId)
    {
        var order = await db.Orders.Include(o => o.Items).Include(o => o.Payments)
            .FirstOrDefaultAsync(o => o.TableId == tableId && o.Status == OrderStatus.Open);
        if (order is not null) return order;
        order = new Order { TableId = tableId, OpenedByUserId = userId };
        db.Orders.Add(order);
        await db.SaveChangesAsync();
        return order;
    }

    /// <summary>An order with nothing left on it and no money taken frees its table.</summary>
    async Task CloseIfEmptyAsync(int orderId)
    {
        var order = await db.Orders.Include(o => o.Items).Include(o => o.Payments).FirstAsync(o => o.Id == orderId);
        if (order.Status == OrderStatus.Open && order.Items.All(i => i.Status == OrderItemStatus.Cancelled) && order.Payments.Count == 0)
        {
            order.Status = OrderStatus.Cancelled;
            order.ClosedAt = DateTime.UtcNow;
            await db.SaveChangesAsync();
        }
    }

    static void EnsureOpen(Order order)
    {
        if (order.Status != OrderStatus.Open) throw new DomainException("Bu adisyon kapalı.");
    }

    public static OrderDto ToDto(Order o) => new(
        o.Id, o.TableId, o.Table?.Name ?? "", o.Status, o.OpenedAt, o.OpenedBy?.FullName ?? "",
        o.DiscountType, o.DiscountValue,
        o.Items.OrderBy(i => i.CreatedAt).ThenBy(i => i.Id).Select(i => new OrderItemDto(i.Id, i.ProductId, i.ProductName,
            i.UnitPrice, i.Quantity, i.PaidQuantity, i.Note, i.Status, i.IsComplimentary, i.SendToKitchen, i.CreatedAt)).ToList(),
        o.Payments.OrderBy(p => p.CreatedAt).Select(p => new PaymentDto(p.Id, p.Amount, p.Method, p.CreatedAt)).ToList(),
        OrderMath.Totals(o));
}
