using ServeDesk.Api.Domain;
using ServeDesk.Api.Services;

namespace ServeDesk.Tests;

public class OrderMathTests
{
    static OrderItem Item(decimal price, int qty, bool comp = false, OrderItemStatus status = OrderItemStatus.New) =>
        new() { ProductName = "x", UnitPrice = price, Quantity = qty, IsComplimentary = comp, Status = status };

    [Fact]
    public void Subtotal_ignores_cancelled_and_complimentary_lines()
    {
        var items = new[] { Item(130, 2), Item(80, 1, comp: true), Item(420, 1, status: OrderItemStatus.Cancelled) };
        Assert.Equal(260, OrderMath.Subtotal(items));
        Assert.Equal(80, OrderMath.ComplimentaryTotal(items));
    }

    [Theory]
    [InlineData(DiscountType.Percent, 10, 26)]
    [InlineData(DiscountType.Percent, 150, 260)]   // clamped to 100%
    [InlineData(DiscountType.Amount, 50, 50)]
    [InlineData(DiscountType.Amount, 999, 260)]    // never more than the bill
    [InlineData(DiscountType.None, 50, 0)]
    public void Discount_is_clamped(DiscountType type, decimal value, decimal expected) =>
        Assert.Equal(expected, OrderMath.Discount(260, type, value));

    [Fact]
    public void Totals_track_payments_and_remaining()
    {
        var order = new Order { DiscountType = DiscountType.Percent, DiscountValue = 10 };
        order.Items.AddRange([Item(100, 3)]);
        order.Payments.Add(new Payment { Amount = 100 });
        var t = OrderMath.Totals(order);
        Assert.Equal((300m, 30m, 270m, 100m, 170m), (t.Subtotal, t.Discount, t.Total, t.Paid, t.Remaining));
    }

    [Fact]
    public void Split_by_items_spreads_the_discount_proportionally()
    {
        var latte = Item(130, 2);
        var burger = Item(420, 1);
        // subtotal 680, 10% off => 612. One latte is 130/680 of the bill => 117.
        Assert.Equal(117, OrderMath.AmountForItems([(latte, 1)], 680, 612));
        Assert.Equal(378, OrderMath.AmountForItems([(burger, 1)], 680, 612));
    }

    [Fact]
    public void Split_by_items_charges_nothing_for_complimentary_lines() =>
        Assert.Equal(0, OrderMath.AmountForItems([(Item(80, 1, comp: true), 1)], 100, 100));

    [Theory]
    [InlineData(100, 3, new[] { 33.34, 33.33, 33.33 })]
    [InlineData(90, 2, new[] { 45.0, 45.0 })]
    [InlineData(0.05, 3, new[] { 0.02, 0.02, 0.01 })]
    public void Equal_split_always_adds_up(decimal amount, int people, double[] expected)
    {
        var shares = OrderMath.EqualSplit(amount, people);
        Assert.Equal(expected.Select(e => (decimal)e), shares);
        Assert.Equal(amount, shares.Sum());
    }

    [Fact]
    public void Equal_split_needs_at_least_one_person() =>
        Assert.Throws<ArgumentOutOfRangeException>(() => OrderMath.EqualSplit(10, 0));

    [Theory]
    [InlineData(117, 200, 83)]
    [InlineData(117, 117, 0)]
    [InlineData(117, 100, 0)]
    public void Change_is_never_negative(decimal due, decimal given, decimal expected) =>
        Assert.Equal(expected, OrderMath.Change(due, given));
}

public class ItemStatusRulesTests
{
    [Theory]
    [InlineData(OrderItemStatus.New, OrderItemStatus.Preparing, true)]
    [InlineData(OrderItemStatus.Preparing, OrderItemStatus.Ready, true)]
    [InlineData(OrderItemStatus.Ready, OrderItemStatus.Served, true)]
    [InlineData(OrderItemStatus.Ready, OrderItemStatus.Preparing, true)]
    [InlineData(OrderItemStatus.New, OrderItemStatus.Served, false)]
    [InlineData(OrderItemStatus.Served, OrderItemStatus.Ready, false)]
    [InlineData(OrderItemStatus.Cancelled, OrderItemStatus.Preparing, false)]
    public void Kitchen_flow_only_moves_forward(OrderItemStatus from, OrderItemStatus to, bool allowed) =>
        Assert.Equal(allowed, ItemStatusRules.CanMove(from, to));

    [Fact]
    public void Only_untouched_items_return_ingredients_to_stock()
    {
        Assert.True(ItemStatusRules.RestoresStock(OrderItemStatus.New));
        Assert.False(ItemStatusRules.RestoresStock(OrderItemStatus.Preparing));
        Assert.False(ItemStatusRules.CanCancel(OrderItemStatus.Ready));
    }
}

public class StockMathTests
{
    static RecipeItem Line(decimal perPortion, decimal inStock, decimal unitCost = 0) =>
        new() { Quantity = perPortion, StockItem = new StockItem { Name = "s", Quantity = inStock, UnitCost = unitCost } };

    [Fact]
    public void Consumption_multiplies_recipe_by_quantity()
    {
        var recipe = new[] { new RecipeItem { StockItemId = 1, Quantity = 18 }, new RecipeItem { StockItemId = 2, Quantity = 200 } };
        Assert.Equal([(1, -36m), (2, -400m)], StockMath.Consumption(recipe, -2));
    }

    [Fact]
    public void Portions_are_limited_by_the_scarcest_ingredient()
    {
        // 5000 g coffee / 18 = 277, 1000 ml milk / 200 = 5
        Assert.Equal(5, StockMath.PortionsAvailable([Line(18, 5000), Line(200, 1000)]));
        Assert.Equal(0, StockMath.PortionsAvailable([Line(18, -40)]));
    }

    [Fact]
    public void Portion_cost_sums_ingredient_costs() =>
        Assert.Equal(24.20m, StockMath.PortionCost([Line(18, 0, 0.90m), Line(200, 0, 0.04m)]));

    [Fact]
    public void Purchase_averages_the_unit_cost()
    {
        Assert.Equal(1.5m, StockService.WeightedAverageCost(100, 1, 100, 2));
        Assert.Equal(2m, StockService.WeightedAverageCost(0, 1, 50, 2));
    }
}
