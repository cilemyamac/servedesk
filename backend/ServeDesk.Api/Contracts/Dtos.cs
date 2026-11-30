using ServeDesk.Api.Domain;

namespace ServeDesk.Api.Contracts;

// Auth
public record LoginRequest(string Username, string Password);
public record UserDto(int Id, string Username, string FullName, UserRole Role);
public record LoginResponse(string Token, DateTime ExpiresAt, UserDto User);

// Floor plan
public record FloorAreaDto(int Id, string Name, IReadOnlyList<FloorTableDto> Tables);
public record FloorTableDto(int Id, string Name, int Seats, int? OrderId, decimal? Total, DateTime? OpenedAt,
    string? Waiter, int ActiveItemCount, int ReadyItemCount);

// Menu
public record MenuCategoryDto(int Id, string Name, string Color, IReadOnlyList<MenuProductDto> Products);
/// <summary>PortionsLeft is null when the product has no recipe (stock is not tracked).</summary>
public record MenuProductDto(int Id, string Name, decimal Price, bool SendToKitchen, int? PortionsLeft);

// Orders
public record OrderItemDto(int Id, int ProductId, string ProductName, decimal UnitPrice, int Quantity, int PaidQuantity,
    string? Note, OrderItemStatus Status, bool IsComplimentary, bool SendToKitchen, DateTime CreatedAt);
public record PaymentDto(int Id, decimal Amount, PaymentMethod Method, DateTime CreatedAt);
public record OrderDto(int Id, int TableId, string TableName, OrderStatus Status, DateTime OpenedAt, string OpenedBy,
    DiscountType DiscountType, decimal DiscountValue, IReadOnlyList<OrderItemDto> Items,
    IReadOnlyList<PaymentDto> Payments, OrderTotals Totals);

public record NewItem(int ProductId, int Quantity, string? Note);
public record AddItemsRequest(IReadOnlyList<NewItem> Items);
public record ItemQuantity(int OrderItemId, int Quantity);
/// <summary>When Items is empty the whole order moves (or merges) to the target table.</summary>
public record MoveItemsRequest(int TargetTableId, IReadOnlyList<ItemQuantity>? Items);
public record DiscountRequest(DiscountType Type, decimal Value);
public record ComplimentaryRequest(bool IsComplimentary);
/// <summary>
/// Pay either for selected lines (split by product) or a free amount (equal split / partial).
/// With neither, the remaining balance is paid.
/// </summary>
public record PayRequest(PaymentMethod Method, decimal? Amount, IReadOnlyList<ItemQuantity>? Items, decimal? CashGiven);
public record PayResponse(OrderDto Order, decimal Paid, decimal Change, bool OrderClosed);

// Kitchen display
public record KitchenItemDto(int Id, string ProductName, int Quantity, string? Note, OrderItemStatus Status, DateTime CreatedAt);
public record KitchenTicketDto(int OrderId, string TableName, string Waiter, DateTime FirstItemAt, IReadOnlyList<KitchenItemDto> Items);
public record ItemStatusRequest(OrderItemStatus Status);

// Stock
public record StockItemDto(int Id, string Name, StockUnit Unit, decimal Quantity, decimal CriticalLevel, decimal UnitCost, bool IsCritical);
public record SaveStockItemRequest(string Name, StockUnit Unit, decimal CriticalLevel, decimal UnitCost);
public record StockEntryRequest(StockMovementType Type, decimal Quantity, decimal? UnitCost, string? Note);
public record StockMovementDto(int Id, int StockItemId, string StockItemName, StockUnit Unit, decimal Quantity,
    StockMovementType Type, string? Note, string User, DateTime CreatedAt);

// Products (admin)
public record RecipeLineDto(int StockItemId, string StockItemName, StockUnit Unit, decimal Quantity);
public record ProductAdminDto(int Id, string Name, int CategoryId, string CategoryName, decimal Price, bool IsActive,
    bool SendToKitchen, decimal PortionCost, IReadOnlyList<RecipeLineDto> Recipe);
public record RecipeLineRequest(int StockItemId, decimal Quantity);
public record SaveProductRequest(string Name, int CategoryId, decimal Price, bool IsActive, bool SendToKitchen,
    IReadOnlyList<RecipeLineRequest> Recipe);
public record CategoryDto(int Id, string Name, string Color);

// Reports
public record ProductSalesDto(string ProductName, int Quantity, decimal Revenue);
public record DayReportDto(DateOnly Date, int OrderCount, int OpenOrderCount, decimal GrossSales, decimal DiscountTotal,
    decimal ComplimentaryTotal, decimal NetSales, decimal CashTotal, decimal CardTotal, decimal IngredientCost,
    int CancelledItemCount, IReadOnlyList<ProductSalesDto> TopProducts, IReadOnlyList<StockItemDto> CriticalStock,
    DateTime? ClosedAt, string? ClosedBy);
