import { CommonModule, DatePipe } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';
import { OrderDto, OrderItemDto, OrderStatusCode, PaymentService, ProductTypeCode } from '../../../shared/services/payment.service';
import { TranslatePipe } from '../../../shared/i18n/translate.pipe';

interface OrderHistoryItem {
  id: number;
  orderCode: string;
  serviceName: string;
  createdDate: string;
  status: string;
  statusClass: string;
  totalAmount: number;
  currency: string;
  items: OrderItemDto[];
}

@Component({
  selector: 'app-user-order-history',
  standalone: true,
  imports: [CommonModule, RouterLink, TranslatePipe],
  templateUrl: './user-order-history.component.html',
  styleUrl: './user-order-history.component.scss',
  providers: [DatePipe]
})
export class UserOrderHistoryComponent implements OnInit {
  orders: OrderHistoryItem[] = [];
  isLoading = false;
  loadError = '';

  constructor(
    private paymentService: PaymentService,
    private datePipe: DatePipe
  ) {}

  ngOnInit(): void {
    this.loadOrders();
  }

  get statusSummary(): string {
    if (!this.orders.length) {
      return 'No orders yet';
    }

    const unpaid = this.orders.filter((order) => order.status.toLowerCase() === 'pending' || order.status.toLowerCase() === 'awaiting payment').length;
    return unpaid > 0 ? `${unpaid} awaiting action` : `${this.orders.length} total orders`;
  }

  private loadOrders(): void {
    this.isLoading = true;
    this.loadError = '';

    this.paymentService.getMyOrders().subscribe({
      next: (orders) => {
        this.orders = this.normalizeOrders(orders ?? []);
        this.isLoading = false;
      },
      error: () => {
        this.orders = [];
        this.isLoading = false;
        this.loadError = 'Unable to load your order history right now.';
      }
    });
  }

  private normalizeOrders(orders: OrderDto[]): OrderHistoryItem[] {
    return (orders || [])
      .map((order) => {
        const firstItem = order.items?.[0];
        return {
          id: order.id,
          orderCode: order.orderCode || `#${order.id}`,
          serviceName: this.getServiceName(firstItem),
          createdDate: order.createdDate || new Date().toISOString(),
          status: this.toStatusLabel(order.status),
          statusClass: this.getStatusClass(order.status),
          totalAmount: Number(order.totalAmount ?? 0),
          currency: order.currency || 'LKR',
          items: order.items || []
        };
      })
      .sort((a, b) => new Date(b.createdDate).getTime() - new Date(a.createdDate).getTime());
  }

  private getServiceName(item?: OrderItemDto | null): string {
    if (!item) {
      return 'Property media order';
    }

    if (item.productType === ProductTypeCode.Media360Tour) {
      return '360 Mapping';
    }

    if (item.productType === ProductTypeCode.MarketingVideo) {
      return 'Videography';
    }

    return item.productName || 'Property media order';
  }

  private toStatusLabel(status: OrderStatusCode): string {
    switch (status) {
      case OrderStatusCode.Draft:
        return 'Draft';
      case OrderStatusCode.AwaitingPayment:
        return 'Awaiting payment';
      case OrderStatusCode.Paid:
        return 'Paid';
      case OrderStatusCode.InProgress:
        return 'In progress';
      case OrderStatusCode.Completed:
        return 'Completed';
      case OrderStatusCode.Cancelled:
        return 'Cancelled';
      case OrderStatusCode.Refunded:
        return 'Refunded';
      default:
        return 'Pending';
    }
  }

  private getStatusClass(status: OrderStatusCode): string {
    switch (status) {
      case OrderStatusCode.Completed:
        return 'bg-emerald-100 text-emerald-700';
      case OrderStatusCode.Cancelled:
      case OrderStatusCode.Refunded:
        return 'bg-red-100 text-red-700';
      case OrderStatusCode.InProgress:
        return 'bg-blue-100 text-blue-700';
      case OrderStatusCode.AwaitingPayment:
      case OrderStatusCode.Draft:
        return 'bg-amber-100 text-amber-700';
      default:
        return 'bg-slate-100 text-slate-700';
    }
  }

  formatPrice(value: number, currency: string): string {
    const amount = Number.isFinite(value) ? value : 0;
    return `${currency} ${amount.toLocaleString('en-US')}`;
  }

  formatDate(value: string): string {
    const date = value ? new Date(value) : null;
    if (!date || Number.isNaN(date.getTime())) {
      return 'Not available';
    }

    return this.datePipe.transform(date, 'dd MMM yyyy') || 'Not available';
  }
}
