import { Injectable, effect, inject, signal } from '@angular/core';
import { HubConnection, HubConnectionBuilder, HubConnectionState, LogLevel } from '@microsoft/signalr';
import { Subject } from 'rxjs';
import { Auth } from './auth';

export interface OrderChanged { orderId: number; tableId: number; }

/**
 * One SignalR connection per logged-in session. The server only pushes "something changed" events;
 * screens listen and re-fetch what they display.
 */
@Injectable({ providedIn: 'root' })
export class Realtime {
  private auth = inject(Auth);
  private connection: HubConnection | null = null;

  readonly orderChanged = new Subject<OrderChanged>();
  readonly stockChanged = new Subject<void>();
  readonly connected = signal(false);

  constructor() {
    effect(() => {
      const token = this.auth.token();
      void this.stop().then(() => { if (token) void this.start(token); });
    });
  }

  private async start(token: string) {
    const c = new HubConnectionBuilder()
      .withUrl('/hubs/orders', { accessTokenFactory: () => token })
      .withAutomaticReconnect()
      .configureLogging(LogLevel.Warning)
      .build();
    c.on('orderChanged', (e: OrderChanged) => this.orderChanged.next(e));
    c.on('stockChanged', () => this.stockChanged.next());
    c.onreconnecting(() => this.connected.set(false));
    c.onreconnected(() => { this.connected.set(true); this.orderChanged.next({ orderId: 0, tableId: 0 }); });
    c.onclose(() => this.connected.set(false));
    this.connection = c;
    try {
      await c.start();
      this.connected.set(true);
    } catch {
      this.connected.set(false);
    }
  }

  private async stop() {
    if (this.connection && this.connection.state !== HubConnectionState.Disconnected) await this.connection.stop();
    this.connection = null;
    this.connected.set(false);
  }
}
