using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ServeDesk.Api.Contracts;
using ServeDesk.Api.Services;

namespace ServeDesk.Api.Controllers;

[ApiController, Route("api/auth")]
public class AuthController(AuthService auth) : ControllerBase
{
    [HttpPost("login"), AllowAnonymous]
    public async Task<ActionResult<LoginResponse>> Login(LoginRequest request) =>
        await auth.LoginAsync(request) is { } result
            ? result
            : Problem(title: "Kullanıcı adı ya da şifre hatalı.", statusCode: StatusCodes.Status401Unauthorized);
}

[ApiController, Route("api"), Authorize(Roles = Roles.FrontOfHouse)]
public class FloorController(CatalogService catalog) : ControllerBase
{
    [HttpGet("floor")]
    public Task<IReadOnlyList<FloorAreaDto>> Floor() => catalog.FloorAsync();

    [HttpGet("menu")]
    public Task<IReadOnlyList<MenuCategoryDto>> Menu() => catalog.MenuAsync();
}

[ApiController, Route("api"), Authorize(Roles = Roles.FrontOfHouse)]
public class OrdersController(OrderService orders) : ControllerBase
{
    /// <summary>The open order on a table, or 204 if the table is free.</summary>
    [HttpGet("tables/{tableId:int}/order")]
    public async Task<ActionResult<OrderDto>> ForTable(int tableId) =>
        await orders.GetOpenForTableAsync(tableId) is { } o ? o : NoContent();

    [HttpPost("tables/{tableId:int}/order/items")]
    public Task<OrderDto> AddItems(int tableId, AddItemsRequest request) => orders.AddItemsAsync(tableId, request, User.UserId());

    [HttpGet("orders/{id:int}")]
    public Task<OrderDto> Get(int id) => orders.GetAsync(id);

    [HttpPost("orders/{id:int}/move")]
    public Task<OrderDto> Move(int id, MoveItemsRequest request) => orders.MoveAsync(id, request, User.UserId());

    [HttpPost("order-items/{itemId:int}/cancel")]
    public Task<OrderDto> Cancel(int itemId) => orders.CancelItemAsync(itemId, User.UserId());

    [HttpPost("order-items/{itemId:int}/serve")]
    public async Task<OrderDto> Serve(int itemId) =>
        await orders.GetAsync(await orders.SetItemStatusAsync(itemId, Domain.OrderItemStatus.Served));

    [HttpPut("order-items/{itemId:int}/complimentary"), Authorize(Roles = Roles.Till)]
    public Task<OrderDto> Complimentary(int itemId, ComplimentaryRequest request) => orders.SetComplimentaryAsync(itemId, request.IsComplimentary);

    [HttpPut("orders/{id:int}/discount"), Authorize(Roles = Roles.Till)]
    public Task<OrderDto> Discount(int id, DiscountRequest request) => orders.SetDiscountAsync(id, request);

    [HttpPost("orders/{id:int}/payments"), Authorize(Roles = Roles.Till)]
    public Task<PayResponse> Pay(int id, PayRequest request) => orders.PayAsync(id, request, User.UserId());
}

[ApiController, Route("api/kitchen")]
public class KitchenController(OrderService orders) : ControllerBase
{
    [HttpGet("tickets"), Authorize(Roles = Roles.KitchenAndService)]
    public Task<IReadOnlyList<KitchenTicketDto>> Tickets() => orders.KitchenTicketsAsync();

    [HttpPut("items/{itemId:int}/status"), Authorize(Roles = Roles.KitchenAndService)]
    public async Task<IActionResult> SetStatus(int itemId, ItemStatusRequest request)
    {
        await orders.SetItemStatusAsync(itemId, request.Status);
        return NoContent();
    }
}

[ApiController, Route("api/stock"), Authorize(Roles = Roles.Till)]
public class StockController(StockService stock) : ControllerBase
{
    [HttpGet]
    public Task<IReadOnlyList<StockItemDto>> List() => stock.ListAsync();

    [HttpPost, Authorize(Roles = Roles.Admin)]
    public Task<StockItemDto> Create(SaveStockItemRequest request) => stock.CreateAsync(request);

    [HttpPut("{id:int}"), Authorize(Roles = Roles.Admin)]
    public Task<StockItemDto> Update(int id, SaveStockItemRequest request) => stock.UpdateAsync(id, request);

    [HttpPost("{id:int}/entries")]
    public Task<StockItemDto> AddEntry(int id, StockEntryRequest request) => stock.AddEntryAsync(id, request, User.UserId());

    [HttpGet("movements")]
    public Task<IReadOnlyList<StockMovementDto>> Movements(int? stockItemId, int take = 100) => stock.MovementsAsync(stockItemId, take);
}

[ApiController, Route("api"), Authorize(Roles = Roles.Admin)]
public class ProductsController(CatalogService catalog) : ControllerBase
{
    [HttpGet("categories")]
    public Task<IReadOnlyList<CategoryDto>> Categories() => catalog.CategoriesAsync();

    [HttpGet("products")]
    public Task<IReadOnlyList<ProductAdminDto>> List() => catalog.ProductsAsync();

    [HttpPost("products")]
    public Task<ProductAdminDto> Create(SaveProductRequest request) => catalog.CreateProductAsync(request);

    [HttpPut("products/{id:int}")]
    public Task<ProductAdminDto> Update(int id, SaveProductRequest request) => catalog.UpdateProductAsync(id, request);
}

[ApiController, Route("api/reports"), Authorize(Roles = Roles.Till)]
public class ReportsController(ReportService reports, BusinessClock clock) : ControllerBase
{
    [HttpGet("day")]
    public Task<DayReportDto> Day(DateOnly? date) => reports.DayAsync(date ?? clock.Today);

    [HttpPost("day/close")]
    public Task<DayReportDto> Close(DateOnly? date) => reports.CloseDayAsync(date ?? clock.Today, User.UserId());
}
