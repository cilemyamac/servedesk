namespace ServeDesk.Api.Domain;

/// <summary>
/// Pure money calculations for an order. Kept free of EF Core so it can be unit tested directly.
/// All amounts are rounded to 2 decimals, midpoints away from zero (how a till rounds).
/// </summary>
public static class OrderMath
{
    public static decimal Round(decimal value) => Math.Round(value, 2, MidpointRounding.AwayFromZero);

    static bool IsBillable(OrderItem i) => i.Status != OrderItemStatus.Cancelled && !i.IsComplimentary;

    /// <summary>Sum of billable lines before discount.</summary>
    public static decimal Subtotal(IEnumerable<OrderItem> items) =>
        Round(items.Where(IsBillable).Sum(i => i.UnitPrice * i.Quantity));

    /// <summary>Value of lines given away for free (ikram).</summary>
    public static decimal ComplimentaryTotal(IEnumerable<OrderItem> items) =>
        Round(items.Where(i => i.Status != OrderItemStatus.Cancelled && i.IsComplimentary)
                   .Sum(i => i.UnitPrice * i.Quantity));

    public static decimal Discount(decimal subtotal, DiscountType type, decimal value) => type switch
    {
        DiscountType.Percent => Round(subtotal * Math.Clamp(value, 0, 100) / 100m),
        DiscountType.Amount => Round(Math.Clamp(value, 0, subtotal)),
        _ => 0m,
    };

    public static OrderTotals Totals(Order order)
    {
        var subtotal = Subtotal(order.Items);
        var discount = Discount(subtotal, order.DiscountType, order.DiscountValue);
        var total = subtotal - discount;
        var paid = Round(order.Payments.Sum(p => p.Amount));
        return new OrderTotals(subtotal, discount, ComplimentaryTotal(order.Items), total, paid, Math.Max(0, total - paid));
    }

    /// <summary>
    /// Amount owed for a chosen set of lines when splitting the bill by product.
    /// The order-level discount is spread proportionally, so every guest gets the same percentage off.
    /// </summary>
    public static decimal AmountForItems(IEnumerable<(OrderItem Item, int Quantity)> selection, decimal subtotal, decimal total)
    {
        var raw = selection.Where(s => IsBillable(s.Item)).Sum(s => s.Item.UnitPrice * s.Quantity);
        if (subtotal <= 0) return 0;
        return Round(raw * total / subtotal);
    }

    /// <summary>
    /// Splits an amount into equal shares that always add back up to the exact amount.
    /// e.g. 100 / 3 = 33.34 + 33.33 + 33.33
    /// </summary>
    public static IReadOnlyList<decimal> EqualSplit(decimal amount, int people)
    {
        if (people < 1) throw new ArgumentOutOfRangeException(nameof(people));
        var cents = (long)Math.Round(amount * 100, MidpointRounding.AwayFromZero);
        var share = cents / people;
        var extra = cents % people;
        return Enumerable.Range(0, people).Select(i => (share + (i < extra ? 1 : 0)) / 100m).ToList();
    }

    public static decimal Change(decimal due, decimal given) => given > due ? Round(given - due) : 0;
}

public record OrderTotals(decimal Subtotal, decimal Discount, decimal Complimentary, decimal Total, decimal Paid, decimal Remaining);

public static class ItemStatusRules
{
    /// <summary>Kitchen items move forward one step at a time; nothing moves after being served or cancelled.</summary>
    public static bool CanMove(OrderItemStatus from, OrderItemStatus to) => (from, to) switch
    {
        (OrderItemStatus.New, OrderItemStatus.Preparing) => true,
        (OrderItemStatus.Preparing, OrderItemStatus.Ready) => true,
        (OrderItemStatus.New, OrderItemStatus.Ready) => true,
        (OrderItemStatus.Ready, OrderItemStatus.Served) => true,
        (OrderItemStatus.Ready, OrderItemStatus.Preparing) => true, // undo a mistaken "ready"
        _ => false,
    };

    public static bool CanCancel(OrderItemStatus s) => s is OrderItemStatus.New or OrderItemStatus.Preparing;

    /// <summary>Ingredients go back to stock only if the kitchen hasn't started; otherwise they are waste.</summary>
    public static bool RestoresStock(OrderItemStatus s) => s == OrderItemStatus.New;
}

public static class StockMath
{
    public static IEnumerable<(int StockItemId, decimal Amount)> Consumption(IEnumerable<RecipeItem> recipe, int quantity) =>
        recipe.Select(r => (r.StockItemId, r.Quantity * quantity));

    /// <summary>How many portions of a product the current stock can still produce.</summary>
    public static int PortionsAvailable(IEnumerable<RecipeItem> recipe)
    {
        var list = recipe.Where(r => r.Quantity > 0 && r.StockItem is not null).ToList();
        if (list.Count == 0) return int.MaxValue;
        return list.Min(r => (int)Math.Floor(Math.Max(0, r.StockItem!.Quantity) / r.Quantity));
    }

    /// <summary>Ingredient cost of one portion.</summary>
    public static decimal PortionCost(IEnumerable<RecipeItem> recipe) =>
        OrderMath.Round(recipe.Where(r => r.StockItem is not null).Sum(r => r.Quantity * r.StockItem!.UnitCost));
}
