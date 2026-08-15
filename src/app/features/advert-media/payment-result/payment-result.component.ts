import { CommonModule } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { NavbarFullComponent } from '../../../components/navbar-full/navbar-full.component';
import { AuthLoginService } from '../../auth/auth.service';
import { AdvertMediaService } from '../advert-media.service';
import {
  OrderDto,
  OrderStatusCode,
  PaymentService,
  PaymentStatusCode
} from '../../../shared/services/payment.service';

type PaymentOutcome = 'success' | 'cancelled';

@Component({
  selector: 'app-payment-result',
  standalone: true,
  imports: [CommonModule, RouterLink, NavbarFullComponent],
  templateUrl: './payment-result.component.html',
  styleUrl: './payment-result.component.scss'
})
export class PaymentResultComponent implements OnInit {
  outcome: PaymentOutcome = 'success';
  orderCode = '';
  sessionId = '';
  returnAdvertId = 0;
  order: OrderDto | null = null;
  isLoading = true;
  loadError = '';

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private authService: AuthLoginService,
    private paymentService: PaymentService,
    private mediaService: AdvertMediaService
  ) { }

  ngOnInit(): void {
    this.outcome = (this.route.snapshot.data['outcome'] as PaymentOutcome) ?? 'success';
    this.orderCode = String(this.route.snapshot.queryParamMap.get('orderCode') || '').trim();
    this.sessionId = String(this.route.snapshot.queryParamMap.get('session_id') || '').trim();
    this.returnAdvertId = Number(this.route.snapshot.queryParamMap.get('advertId') || 0) || 0;

    if (!this.authService.loggedIn()) {
      this.router.navigate(['/auth/login'], {
        queryParams: { returnUrl: this.router.url }
      });
      return;
    }

    this.loadOrder();
  }

  get isPaid(): boolean {
    return this.order?.paymentStatus === PaymentStatusCode.Paid;
  }

  get isCancelled(): boolean {
    return this.order?.status === OrderStatusCode.Cancelled;
  }

  /** Paid on Stripe but our record has not caught up yet. */
  get isSettling(): boolean {
    return this.outcome === 'success' && !!this.order && !this.isPaid;
  }

  get advertId(): number | null {
    const item = this.order?.items?.find((line) => !!line.advertId);
    return item?.advertId ?? (this.returnAdvertId > 0 ? this.returnAdvertId : null);
  }

  /** A cancelled buy now has no order to show, and that is the point of it. */
  get hasNothingToShow(): boolean {
    return this.outcome === 'cancelled' && !this.order;
  }

  formatMoney(amount: number | undefined, currency: string | undefined): string {
    const value = Number(amount ?? 0);
    return `${currency || 'LKR'} ${value.toLocaleString()}`;
  }

  retryPayment(): void {
    if (!this.order) {
      return;
    }

    this.isLoading = true;
    this.loadError = '';

    this.paymentService.createCheckoutSession(this.order.id).subscribe({
      next: (session) => {
        if (!session?.url) {
          this.isLoading = false;
          this.loadError = 'Could not reopen the payment page. Please try again.';
          return;
        }

        window.location.href = session.url;
      },
      error: (error) => {
        this.isLoading = false;
        this.loadError = this.readError(error, 'Could not reopen the payment page.');
      }
    });
  }

  private loadOrder(): void {
    this.isLoading = true;

    // On the way back from Stripe the webhook may still be in flight, so the
    // session is read back directly to settle the order before it renders.
    const request$ = this.outcome === 'success' && this.sessionId
      ? this.paymentService.syncCheckoutSession(this.sessionId)
      : this.orderCode
        ? this.paymentService.getOrderByCode(this.orderCode)
        : null;

    if (!request$) {
      this.isLoading = false;

      // Cancelling before paying is a normal outcome, not an error: there is no
      // order because none was ever created.
      if (this.outcome !== 'cancelled') {
        this.loadError = 'No order reference was returned by the payment provider.';
      }

      return;
    }

    request$.subscribe({
      next: (order) => {
        this.isLoading = false;
        this.order = order;

        if (!order) {
          this.loadError = 'That order could not be found.';
          return;
        }

        // Only a confirmed payment retires the draft.
        if (order.paymentStatus === PaymentStatusCode.Paid) {
          this.mediaService.clearDraft();
        }
      },
      error: (error) => {
        this.isLoading = false;
        this.loadError = this.readError(error, 'Could not load the order.');
      }
    });
  }

  private readError(error: any, fallback: string): string {
    return String(
      error?.error?.responseBody?.description?.[0]
      ?? error?.error?.responseBody?.description
      ?? error?.error?.message
      ?? error?.message
      ?? fallback
    ).trim() || fallback;
  }
}
