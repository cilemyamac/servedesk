// Mirrors the C# DTOs in backend/ServeDesk.Api/Contracts/Dtos.cs (enums travel as strings).

export type UserRole = 'Admin' | 'Waiter' | 'Kitchen' | 'Cashier';
export type OrderStatus = 'Open' | 'Closed' | 'Cancelled';
export type OrderItemStatus = 'New' | 'Preparing' | 'Ready' | 'Served' | 'Cancelled';
export type PaymentMethod = 'Cash' | 'Card';
export type DiscountType = 'None' | 'Percent' | 'Amount';
export type StockUnit = 'Gram' | 'Milliliter' | 'Piece';
export type StockMovementType = 'Purchase' | 'Sale' | 'SaleReturn' | 'Waste' | 'Adjustment';

export interface User { id: number; username: string; fullName: string; role: UserRole; }
export interface LoginResponse { token: string; expiresAt: string; user: User; }

export interface FloorTable {
  id: number; name: string; seats: number; orderId: number | null; total: number | null;
  openedAt: string | null; waiter: string | null; activeItemCount: number; readyItemCount: number;
}
export interface FloorArea { id: number; name: string; tables: FloorTable[]; }

export interface MenuProduct { id: number; name: string; price: number; sendToKitchen: boolean; portionsLeft: number | null; }
export interface MenuCategory { id: number; name: string; color: string; products: MenuProduct[]; }

export interface OrderItem {
  id: number; productId: number; productName: string; unitPrice: number; quantity: number; paidQuantity: number;
  note: string | null; status: OrderItemStatus; isComplimentary: boolean; sendToKitchen: boolean; createdAt: string;
}
export interface Payment { id: number; amount: number; method: PaymentMethod; createdAt: string; }
export interface OrderTotals { subtotal: number; discount: number; complimentary: number; total: number; paid: number; remaining: number; }
export interface Order {
  id: number; tableId: number; tableName: string; status: OrderStatus; openedAt: string; openedBy: string;
  discountType: DiscountType; discountValue: number; items: OrderItem[]; payments: Payment[]; totals: OrderTotals;
}
export interface ItemQuantity { orderItemId: number; quantity: number; }
export interface PayResponse { order: Order; paid: number; change: number; orderClosed: boolean; }

export interface KitchenItem { id: number; productName: string; quantity: number; note: string | null; status: OrderItemStatus; createdAt: string; }
export interface KitchenTicket { orderId: number; tableName: string; waiter: string; firstItemAt: string; items: KitchenItem[]; }

export interface StockItem { id: number; name: string; unit: StockUnit; quantity: number; criticalLevel: number; unitCost: number; isCritical: boolean; }
export interface StockMovement {
  id: number; stockItemId: number; stockItemName: string; unit: StockUnit; quantity: number;
  type: StockMovementType; note: string | null; user: string; createdAt: string;
}

export interface RecipeLine { stockItemId: number; stockItemName: string; unit: StockUnit; quantity: number; }
export interface ProductAdmin {
  id: number; name: string; categoryId: number; categoryName: string; price: number; isActive: boolean;
  sendToKitchen: boolean; portionCost: number; recipe: RecipeLine[];
}
export interface Category { id: number; name: string; color: string; }

export interface ProductSales { productName: string; quantity: number; revenue: number; }
export interface DayReport {
  date: string; orderCount: number; openOrderCount: number; grossSales: number; discountTotal: number;
  complimentaryTotal: number; netSales: number; cashTotal: number; cardTotal: number; ingredientCost: number;
  cancelledItemCount: number; topProducts: ProductSales[]; criticalStock: StockItem[];
  closedAt: string | null; closedBy: string | null;
}

// Turkish labels for the UI
export const roleLabel: Record<UserRole, string> = { Admin: 'Yönetici', Waiter: 'Garson', Kitchen: 'Mutfak', Cashier: 'Kasiyer' };
export const itemStatusLabel: Record<OrderItemStatus, string> = {
  New: 'Yeni', Preparing: 'Hazırlanıyor', Ready: 'Hazır', Served: 'Servis edildi', Cancelled: 'İptal',
};
export const unitLabel: Record<StockUnit, string> = { Gram: 'g', Milliliter: 'ml', Piece: 'adet' };
export const movementLabel: Record<StockMovementType, string> = {
  Purchase: 'Alım', Sale: 'Satış', SaleReturn: 'İptal iadesi', Waste: 'Zayi', Adjustment: 'Sayım',
};
