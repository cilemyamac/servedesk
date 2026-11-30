using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;

namespace ServeDesk.Api.Hubs;

/// <summary>
/// Push-only hub. Clients never call the server through it; they listen for change events
/// and re-fetch what they show (floor plan, order screen, kitchen display).
/// </summary>
[Authorize]
public class OrdersHub : Hub;

public interface IRealtimeNotifier
{
    Task OrderChangedAsync(int orderId, int tableId);
    Task StockChangedAsync();
}

public class RealtimeNotifier(IHubContext<OrdersHub> hub) : IRealtimeNotifier
{
    public Task OrderChangedAsync(int orderId, int tableId) =>
        hub.Clients.All.SendAsync("orderChanged", new { orderId, tableId });

    public Task StockChangedAsync() => hub.Clients.All.SendAsync("stockChanged");
}
