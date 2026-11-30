import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import {
  Category, DayReport, DiscountType, FloorArea, ItemQuantity, KitchenTicket, LoginResponse, MenuCategory, Order,
  OrderItemStatus, PayResponse, PaymentMethod, ProductAdmin, StockItem, StockMovement, StockMovementType, StockUnit,
} from './models';

/** Thin promise-based wrapper over the REST API. Errors surface through the HTTP interceptor. */
@Injectable({ providedIn: 'root' })
export class Api {
  private http = inject(HttpClient);
  private get = <T>(url: string, params?: HttpParams) => firstValueFrom(this.http.get<T>('/api' + url, { params }));
  private post = <T>(url: string, body: unknown = {}) => firstValueFrom(this.http.post<T>('/api' + url, body));
  private put = <T>(url: string, body: unknown) => firstValueFrom(this.http.put<T>('/api' + url, body));

  login = (username: string, password: string) => this.post<LoginResponse>('/auth/login', { username, password });

  floor = () => this.get<FloorArea[]>('/floor');
  menu = () => this.get<MenuCategory[]>('/menu');

  tableOrder = (tableId: number) => this.get<Order | null>(`/tables/${tableId}/order`);
  addItems = (tableId: number, items: { productId: number; quantity: number; note?: string | null }[]) =>
    this.post<Order>(`/tables/${tableId}/order/items`, { items });
  order = (id: number) => this.get<Order>(`/orders/${id}`);
  move = (orderId: number, targetTableId: number, items: ItemQuantity[] | null) =>
    this.post<Order>(`/orders/${orderId}/move`, { targetTableId, items });
  cancelItem = (itemId: number) => this.post<Order>(`/order-items/${itemId}/cancel`);
  serveItem = (itemId: number) => this.post<Order>(`/order-items/${itemId}/serve`);
  setComplimentary = (itemId: number, isComplimentary: boolean) =>
    this.put<Order>(`/order-items/${itemId}/complimentary`, { isComplimentary });
  setDiscount = (orderId: number, type: DiscountType, value: number) =>
    this.put<Order>(`/orders/${orderId}/discount`, { type, value });
  pay = (orderId: number, body: { method: PaymentMethod; amount?: number; items?: ItemQuantity[]; cashGiven?: number }) =>
    this.post<PayResponse>(`/orders/${orderId}/payments`, body);

  kitchenTickets = () => this.get<KitchenTicket[]>('/kitchen/tickets');
  setItemStatus = (itemId: number, status: OrderItemStatus) =>
    firstValueFrom(this.http.put<void>(`/api/kitchen/items/${itemId}/status`, { status }));

  stock = () => this.get<StockItem[]>('/stock');
  createStockItem = (body: { name: string; unit: StockUnit; criticalLevel: number; unitCost: number }) =>
    this.post<StockItem>('/stock', body);
  stockEntry = (id: number, body: { type: StockMovementType; quantity: number; unitCost?: number | null; note?: string }) =>
    this.post<StockItem>(`/stock/${id}/entries`, body);
  movements = (stockItemId?: number) => {
    let p = new HttpParams().set('take', 100);
    if (stockItemId) p = p.set('stockItemId', stockItemId);
    return this.get<StockMovement[]>('/stock/movements', p);
  };

  categories = () => this.get<Category[]>('/categories');
  products = () => this.get<ProductAdmin[]>('/products');
  saveProduct = (id: number | null, body: unknown) =>
    id ? this.put<ProductAdmin>(`/products/${id}`, body) : this.post<ProductAdmin>('/products', body);

  dayReport = (date?: string) => this.get<DayReport>('/reports/day', date ? new HttpParams().set('date', date) : undefined);
  closeDay = (date: string) => this.post<DayReport>(`/reports/day/close?date=${date}`);
}
