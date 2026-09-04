import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ResponseModel } from '../models/response.mode';

export type AdvertMediaRequestType = '360Video' | 'MarketingVideo';

/** Mirrors sewili.data.domain.Enums.ProductType. */
export enum ProductTypeCode {
  None = 0,
  Media360Tour = 1,
  MarketingVideo = 2
}

/** Mirrors sewili.data.domain.Enums.OrderStatus. */
export enum OrderStatusCode {
  Draft = 0,
  AwaitingPayment = 1,
  Paid = 2,
  InProgress = 3,
  Completed = 4,
  Cancelled = 5,
  Refunded = 6
}

/** Mirrors sewili.data.domain.Enums.PaymentStatus. */
export enum PaymentStatusCode {
  Pending = 0,
  Authorized = 1,
  Paid = 2,
  PartiallyRefunded = 3,
  Refunded = 4,
  Failed = 5,
  Cancelled = 6
}

/** Mirrors sewili.data.domain.Enums.PaymentMethod. */
export enum PaymentMethodCode {
  None = 0,
  Invoice = 1,
  Card = 2,
  BankTransfer = 3,
  Cash = 4
}

export interface ProductDto {
  id: number;
  productCode: string;
  productType: ProductTypeCode;
  name: string;
  tagline?: string | null;
  description?: string | null;
  unitPrice: number;
  currency: string;
  turnaroundDays: number;
  scope?: string | null;
  displayOrder: number;
  isPopular: boolean;
  isActive: boolean;
}

export interface CartItemDto {
  id: number;
  cartItemCode: string;
  productId: number;
  productCode: string;
  productName: string;
  productType: ProductTypeCode;
  unitPrice: number;
  quantity: number;
  discountAmount: number;
  lineTotal: number;
  currency: string;
  advertId?: number | null;
  videoStyle?: string | null;
  preferredDate?: string | null;
  contactName?: string | null;
  contactPhone?: string | null;
  contactEmail?: string | null;
  notes?: string | null;
  isEnabled: boolean;
}

export interface CartDto {
  id: number;
  cartCode: string;
  status: number;
  currency: string;
  subTotal: number;
  discountAmount: number;
  taxAmount: number;
  totalAmount: number;
  couponCode?: string | null;
  items: CartItemDto[];
}

export interface OrderItemDto {
  id: number;
  orderItemCode: string;
  productCode: string;
  productName: string;
  productType: ProductTypeCode;
  unitPrice: number;
  quantity: number;
  discountAmount: number;
  lineTotal: number;
  currency: string;
  advertId?: number | null;
  videoStyle?: string | null;
  preferredDate?: string | null;
  advertMediaRequestId?: number | null;
  isFulfilled: boolean;
}

export interface OrderPaymentDto {
  id: number;
  paymentCode: string;
  orderId: number;
  method: PaymentMethodCode;
  status: PaymentStatusCode;
  amount: number;
  refundedAmount: number;
  currency: string;
  provider?: string | null;
  providerTransactionId?: string | null;
  failureReason?: string | null;
  paidDate?: string | null;
}

export interface OrderDto {
  id: number;
  orderCode: string;
  status: OrderStatusCode;
  paymentStatus: PaymentStatusCode;
  paymentMethod: PaymentMethodCode;
  currency: string;
  subTotal: number;
  discountAmount: number;
  taxAmount: number;
  totalAmount: number;
  amountPaid: number;
  amountRefunded: number;
  billingName: string;
  billingEmail: string;
  billingPhone?: string | null;
  billingAddress?: string | null;
  invoiceId?: string | null;
  invoiceUrl?: string | null;
  paidDate?: string | null;
  completedDate?: string | null;
  cancelledDate?: string | null;
  cancellationReason?: string | null;
  createdDate: string;
  items: OrderItemDto[];
  payments: OrderPaymentDto[];
}

export interface AddCartItemInput {
  ProductCode: string;
  Quantity?: number;
  AdvertId?: number | null;
  VideoStyle?: string | null;
  PreferredDate?: string | null;
  ContactName?: string | null;
  ContactPhone?: string | null;
  ContactEmail?: string | null;
  Notes?: string | null;
}

export interface BillingDetailsInput {
  BillingName: string;
  BillingEmail: string;
  BillingPhone?: string | null;
  BillingAddress?: string | null;
  PaymentMethod: PaymentMethodCode;
}

export interface BuyNowInput extends BillingDetailsInput {
  Item: AddCartItemInput;
}

/** One videographer offered for one slot, with enough to choose between them. */
export interface SlotVideographer {
  userId: number;
  name: string;

  /** Mean of their visible reviews, 0 when they have none yet. */
  rating: number;
  reviewCount: number;

  /** Shoots actually completed. A 5 from one job is not five jobs. */
  completedShoots: number;
}

export interface CaptureSlotDto {
  /** UTC instant, sent back verbatim when ordering. */
  startDate: string;
  endDate: string;
  /** Crew local times, already formatted by the API. */
  startTimeLabel: string;
  endTimeLabel: string;
  isAvailable: boolean;

  /**
   * Who is free at this time.
   *
   * The buyer used to see a bare "available" and the API handed the job to
   * whoever came first in the crew list. Somebody is coming to your property,
   * so they are named and chosen. Empty on a slot that cannot be booked.
   */
  videographers: SlotVideographer[];
}

/** A crew member's public page: who they are and how they have done. */
export interface VideographerProfile {
  userId: number;
  name: string;
  rating: number;
  reviewCount: number;
  completedShoots: number;

  /** How many gave each star, index 0 is one star through index 4 for five. */
  ratingBreakdown: number[];
  reviews: VideographerReview[];

  /**
   * Set when the signed in reader has a completed shoot with this person that
   * they have not reviewed. The only case where the form may be offered.
   */
  reviewableBookingId?: number | null;
  reviewableBookingLabel?: string | null;
}

export interface VideographerReview {
  id: number;
  reviewerName: string;
  rating: number;
  title?: string | null;
  comment?: string | null;
  createdOn: string;
  isMine: boolean;
}

export interface CaptureDayDto {
  date: string;
  dateKey: string;
  isWorkingDay: boolean;
  holidayName?: string | null;
  slots: CaptureSlotDto[];
}

export interface CaptureAvailabilityDto {
  fromDate: string;
  toDate: string;
  slotDurationHours: number;
  workingHours: string;
  hasCrew: boolean;

  /**
   * Why there is no crew, when there is none.
   *
   * The API works this out - "nobody holds the role" and "every holder is also
   * staff" look identical from outside and need different fixes - and the
   * picker was dropping it on the floor in favour of a generic line. That is
   * how a published schedule came to show nothing with no clue why.
   */
  noCrewReason?: string | null;

  days: CaptureDayDto[];
}

/** A buyer's hold on a slot. Says nothing about which videographer took it. */
export interface CaptureHoldDto {
  bookingId: number;
  bookingCode: string;
  startDate: string;
  endDate: string;
  startTimeLabel: string;
  endTimeLabel: string;
  localDateKey: string;

  /** When the hold lapses and the slot returns to the pool. */
  expiresOn?: string | null;
}

export interface CheckoutSessionDto {
  sessionId: string;
  url: string;
  publishableKey: string;
  orderId: number;
  orderCode: string;
  amount: number;
  currency: string;
}

/**
 * Client for payment-api. Prices are never sent from here: the server reads them
 * from the product catalogue by product code.
 */
@Injectable({
  providedIn: 'root',
})
export class PaymentService {
  private productsUrl = environment.paymentUrl + 'products/';
  private cartUrl = environment.paymentUrl + 'cart/';
  private ordersUrl = environment.paymentUrl + 'orders/';
  private paymentsUrl = environment.paymentUrl + 'payments/';

  private readonly skip404 = new HttpHeaders({ 'x-skip-404-redirect': '1' });

  constructor(private http: HttpClient) { }

  // Catalogue
  getProducts(includeInactive = false): Observable<ProductDto[]> {
    return this.http
      .get<ResponseModel>(this.productsUrl + 'list', {
        params: { includeInactive: String(includeInactive) },
        headers: this.skip404
      })
      .pipe(map((response) => this.content<ProductDto[]>(response) ?? []));
  }

  getProductByCode(productCode: string): Observable<ProductDto | null> {
    return this.http
      .get<ResponseModel>(this.productsUrl + 'getByCode', {
        params: { productCode },
        headers: this.skip404
      })
      .pipe(map((response) => this.content<ProductDto>(response)));
  }

  /** Bookable capture slots. The API returns times only, never who is assigned. */
  getAvailability(from: string, to: string): Observable<CaptureAvailabilityDto | null> {
    return this.http
      .get<ResponseModel>(environment.paymentUrl + 'schedule/availability', {
        params: { from, to },
        headers: this.skip404
      })
      .pipe(map((response) => this.content<CaptureAvailabilityDto>(response)));
  }

  /**
   * Holds the slot the moment it is picked, so nobody else is offered the same
   * time while this buyer fills in the form. The hold lapses on its own, so
   * abandoning the page puts the slot back on sale.
   */
  holdSlot(
    startDate: string,
    advertId?: number | null,
    productCode?: string | null,
    videographerUserId?: number | null
  ): Observable<CaptureHoldDto | null> {
    return this.http
      .post<ResponseModel>(environment.paymentUrl + 'schedule/hold', {
        StartDate: startDate,
        AdvertId: advertId ?? null,
        ProductCode: productCode ?? null,

        // Named, so the API books this person or refuses. Left null it falls
        // back to the old behaviour and allocates whoever is free.
        VideographerUserId: videographerUserId ?? null
      })
      .pipe(map((response) => this.content<CaptureHoldDto>(response)));
  }

  /** Bookable crew with their ratings, for the directory page. */
  getVideographers(): Observable<SlotVideographer[]> {
    return this.http
      .get<ResponseModel>(environment.paymentUrl + 'schedule/crew', { headers: this.skip404 })
      .pipe(map((response) => this.content<SlotVideographer[]>(response) ?? []));
  }

  /** One crew member's page. Readable signed out; the review form is not. */
  getVideographer(userId: number): Observable<VideographerProfile | null> {
    return this.http
      .get<ResponseModel>(environment.paymentUrl + 'schedule/crew/' + userId, { headers: this.skip404 })
      .pipe(map((response) => this.content<VideographerProfile>(response)));
  }

  /** A verdict on a completed shoot. The API checks the booking is the caller's. */
  submitVideographerReview(payload: {
    mediaBookingId: number;
    rating: number;
    title?: string | null;
    comment?: string | null;
  }): Observable<VideographerReview | null> {
    return this.http
      .post<ResponseModel>(environment.paymentUrl + 'schedule/crew/review', {
        MediaBookingId: payload.mediaBookingId,
        Rating: payload.rating,
        Title: payload.title ?? null,
        Comment: payload.comment ?? null
      })
      .pipe(map((response) => this.content<VideographerReview>(response)));
  }

  /** Drops this buyer's own hold, e.g. when they pick a different slot. */
  releaseHold(bookingId: number): Observable<boolean> {
    return this.http
      .post<ResponseModel>(environment.paymentUrl + 'schedule/releaseHold',
        { BookingId: bookingId }, { headers: this.skip404 })
      .pipe(map((response) => !!this.content<boolean>(response)));
  }

  // Cart
  getMyCart(): Observable<CartDto | null> {
    return this.http
      .get<ResponseModel>(this.cartUrl + 'myCart', { headers: this.skip404 })
      .pipe(map((response) => this.content<CartDto>(response)));
  }

  addCartItem(payload: AddCartItemInput): Observable<CartDto | null> {
    return this.http
      .post<ResponseModel>(this.cartUrl + 'addItem', payload, { headers: this.skip404 })
      .pipe(map((response) => this.content<CartDto>(response)));
  }

  updateCartItem(payload: {
    CartItemId: number;
    Quantity: number;
    VideoStyle?: string | null;
    PreferredDate?: string | null;
    ContactName?: string | null;
    ContactPhone?: string | null;
    ContactEmail?: string | null;
    Notes?: string | null;
    IsEnabled?: boolean;
  }): Observable<CartDto | null> {
    return this.http
      .put<ResponseModel>(this.cartUrl + 'updateItem', payload, { headers: this.skip404 })
      .pipe(map((response) => this.content<CartDto>(response)));
  }

  removeCartItem(cartItemId: number): Observable<CartDto | null> {
    return this.http
      .delete<ResponseModel>(this.cartUrl + 'removeItem', {
        params: { cartItemId: String(cartItemId) },
        headers: this.skip404
      })
      .pipe(map((response) => this.content<CartDto>(response)));
  }

  clearCart(): Observable<CartDto | null> {
    return this.http
      .delete<ResponseModel>(this.cartUrl + 'clear', { headers: this.skip404 })
      .pipe(map((response) => this.content<CartDto>(response)));
  }

  // Orders
  buyNow(payload: BuyNowInput): Observable<OrderDto | null> {
    return this.http
      .post<ResponseModel>(this.ordersUrl + 'buyNow', payload, { headers: this.skip404 })
      .pipe(map((response) => this.content<OrderDto>(response)));
  }

  checkoutCart(payload: BillingDetailsInput & { CouponCode?: string | null }): Observable<OrderDto | null> {
    return this.http
      .post<ResponseModel>(this.ordersUrl + 'checkoutCart', payload, { headers: this.skip404 })
      .pipe(map((response) => this.content<OrderDto>(response)));
  }

  getMyOrders(): Observable<OrderDto[]> {
    return this.http
      .get<ResponseModel>(this.ordersUrl + 'myOrders', { headers: this.skip404 })
      .pipe(map((response) => this.content<OrderDto[]>(response) ?? []));
  }

  getOrder(orderId: number): Observable<OrderDto | null> {
    return this.http
      .get<ResponseModel>(this.ordersUrl + 'getOrder', {
        params: { orderId: String(orderId) },
        headers: this.skip404
      })
      .pipe(map((response) => this.content<OrderDto>(response)));
  }

  getOrderByCode(orderCode: string): Observable<OrderDto | null> {
    return this.http
      .get<ResponseModel>(this.ordersUrl + 'getByCode', {
        params: { orderCode },
        headers: this.skip404
      })
      .pipe(map((response) => this.content<OrderDto>(response)));
  }

  cancelOrder(orderId: number, reason?: string): Observable<OrderDto | null> {
    return this.http
      .post<ResponseModel>(this.ordersUrl + 'cancel', { OrderId: orderId, Reason: reason ?? null }, {
        headers: this.skip404
      })
      .pipe(map((response) => this.content<OrderDto>(response)));
  }

  // Stripe

  /**
   * Buy now: opens Stripe for a single package. No order exists until the payment
   * is confirmed, so abandoning checkout leaves nothing behind.
   */
  startCheckout(payload: BuyNowInput): Observable<CheckoutSessionDto | null> {
    return this.http
      .post<ResponseModel>(this.paymentsUrl + 'startCheckout', payload, { headers: this.skip404 })
      .pipe(map((response) => this.content<CheckoutSessionDto>(response)));
  }

  createCheckoutSession(orderId: number, idempotencyKey?: string): Observable<CheckoutSessionDto | null> {
    return this.http
      .post<ResponseModel>(this.paymentsUrl + 'createCheckoutSession', {
        OrderId: orderId,
        IdempotencyKey: idempotencyKey ?? null
      }, { headers: this.skip404 })
      .pipe(map((response) => this.content<CheckoutSessionDto>(response)));
  }

  /** Reads the session back from Stripe so the return page is right even before the webhook lands. */
  syncCheckoutSession(sessionId: string): Observable<OrderDto | null> {
    return this.http
      .get<ResponseModel>(this.paymentsUrl + 'syncSession', {
        params: { sessionId },
        headers: this.skip404
      })
      .pipe(map((response) => this.content<OrderDto>(response)));
  }

  getOrderPayments(orderId: number): Observable<OrderPaymentDto[]> {
    return this.http
      .get<ResponseModel>(this.paymentsUrl + 'orderPayments', {
        params: { orderId: String(orderId) },
        headers: this.skip404
      })
      .pipe(map((response) => this.content<OrderPaymentDto[]>(response) ?? []));
  }

  refund(paymentId: number, amount?: number, reason?: string): Observable<OrderPaymentDto | null> {
    return this.http
      .post<ResponseModel>(this.paymentsUrl + 'refund', {
        PaymentId: paymentId,
        Amount: amount ?? null,
        Reason: reason ?? null
      }, { headers: this.skip404 })
      .pipe(map((response) => this.content<OrderPaymentDto>(response)));
  }

  private content<T>(response: any): T | null {
    return (response?.responseBody?.content
      ?? response?.ResponseBody?.Content
      ?? null) as T | null;
  }
}
