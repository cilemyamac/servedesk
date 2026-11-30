namespace ServeDesk.Api.Domain;

public enum UserRole { Admin = 0, Waiter = 1, Kitchen = 2, Cashier = 3 }

public enum OrderStatus { Open = 0, Closed = 1, Cancelled = 2 }

/// <summary>Lifecycle of a single order line on its way from the waiter to the guest.</summary>
public enum OrderItemStatus { New = 0, Preparing = 1, Ready = 2, Served = 3, Cancelled = 4 }

public enum PaymentMethod { Cash = 0, Card = 1 }

public enum DiscountType { None = 0, Percent = 1, Amount = 2 }

public enum StockUnit { Gram = 0, Milliliter = 1, Piece = 2 }

public enum StockMovementType { Purchase = 0, Sale = 1, SaleReturn = 2, Waste = 3, Adjustment = 4 }

public class User
{
    public int Id { get; set; }
    public required string Username { get; set; }
    public required string FullName { get; set; }
    public string PasswordHash { get; set; } = "";
    public UserRole Role { get; set; }
    public bool IsActive { get; set; } = true;
}

public class Area
{
    public int Id { get; set; }
    public required string Name { get; set; }
    public int SortOrder { get; set; }
    public List<DiningTable> Tables { get; set; } = [];
}

public class DiningTable
{
    public int Id { get; set; }
    public required string Name { get; set; }
    public int AreaId { get; set; }
    public Area? Area { get; set; }
    public int Seats { get; set; }
    public int SortOrder { get; set; }
}

public class Category
{
    public int Id { get; set; }
    public required string Name { get; set; }
    public string Color { get; set; } = "#E0785A";
    public int SortOrder { get; set; }
    public List<Product> Products { get; set; } = [];
}

public class Product
{
    public int Id { get; set; }
    public required string Name { get; set; }
    public int CategoryId { get; set; }
    public Category? Category { get; set; }
    public decimal Price { get; set; }
    public bool IsActive { get; set; } = true;
    /// <summary>False for items served straight from the bar/fridge (e.g. a bottled soda).</summary>
    public bool SendToKitchen { get; set; } = true;
    public List<RecipeItem> Recipe { get; set; } = [];
}

public class StockItem
{
    public int Id { get; set; }
    public required string Name { get; set; }
    public StockUnit Unit { get; set; }
    public decimal Quantity { get; set; }
    public decimal CriticalLevel { get; set; }
    public decimal UnitCost { get; set; }
}

/// <summary>How much of a stock item one unit of a product consumes.</summary>
public class RecipeItem
{
    public int Id { get; set; }
    public int ProductId { get; set; }
    public Product? Product { get; set; }
    public int StockItemId { get; set; }
    public StockItem? StockItem { get; set; }
    public decimal Quantity { get; set; }
}

public class StockMovement
{
    public int Id { get; set; }
    public int StockItemId { get; set; }
    public StockItem? StockItem { get; set; }
    /// <summary>Signed change: positive adds to stock, negative removes.</summary>
    public decimal Quantity { get; set; }
    public StockMovementType Type { get; set; }
    public string? Note { get; set; }
    public int? OrderItemId { get; set; }
    public int UserId { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public class Order
{
    public int Id { get; set; }
    public int TableId { get; set; }
    public DiningTable? Table { get; set; }
    public OrderStatus Status { get; set; } = OrderStatus.Open;
    public DateTime OpenedAt { get; set; } = DateTime.UtcNow;
    public DateTime? ClosedAt { get; set; }
    public int OpenedByUserId { get; set; }
    public User? OpenedBy { get; set; }
    public DiscountType DiscountType { get; set; }
    public decimal DiscountValue { get; set; }
    public List<OrderItem> Items { get; set; } = [];
    public List<Payment> Payments { get; set; } = [];
}

public class OrderItem
{
    public int Id { get; set; }
    public int OrderId { get; set; }
    public Order? Order { get; set; }
    public int ProductId { get; set; }
    public Product? Product { get; set; }
    /// <summary>Name and price are copied so later menu changes don't rewrite history.</summary>
    public required string ProductName { get; set; }
    public decimal UnitPrice { get; set; }
    public int Quantity { get; set; }
    public int PaidQuantity { get; set; }
    public string? Note { get; set; }
    public OrderItemStatus Status { get; set; } = OrderItemStatus.New;
    public bool IsComplimentary { get; set; }
    public bool SendToKitchen { get; set; } = true;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? ReadyAt { get; set; }
    public int CreatedByUserId { get; set; }
}

public class Payment
{
    public int Id { get; set; }
    public int OrderId { get; set; }
    public Order? Order { get; set; }
    public decimal Amount { get; set; }
    public PaymentMethod Method { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public int UserId { get; set; }
}

public class DayClosure
{
    public int Id { get; set; }
    public DateOnly BusinessDate { get; set; }
    public DateTime ClosedAt { get; set; } = DateTime.UtcNow;
    public int ClosedByUserId { get; set; }
    public int OrderCount { get; set; }
    public decimal GrossSales { get; set; }
    public decimal DiscountTotal { get; set; }
    public decimal ComplimentaryTotal { get; set; }
    public decimal NetSales { get; set; }
    public decimal CashTotal { get; set; }
    public decimal CardTotal { get; set; }
}
