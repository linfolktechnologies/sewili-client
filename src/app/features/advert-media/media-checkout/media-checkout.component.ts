import { CommonModule } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { NavbarFullComponent } from '../../../components/navbar-full/navbar-full.component';
import { AuthLoginService } from '../../auth/auth.service';
import {
  BuyNowInput,
  PaymentMethodCode,
  PaymentService
} from '../../../shared/services/payment.service';
import {
  AdvertMediaDraft,
  AdvertMediaPackage,
  AdvertMediaService,
  MEDIA_PRICE_CURRENCY
} from '../advert-media.service';

@Component({
  selector: 'app-media-checkout',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink, NavbarFullComponent],
  templateUrl: './media-checkout.component.html',
  styleUrl: './media-checkout.component.scss'
})
export class MediaCheckoutComponent implements OnInit {
  advertId = 0;
  draft: AdvertMediaDraft | null = null;
  selectedPackage: AdvertMediaPackage | null = null;

  /** Authoritative price from the catalogue. The local package is display only. */
  serverPrice: number | null = null;
  serverCurrency = MEDIA_PRICE_CURRENCY;
  catalogError = '';

  isSubmitting = false;
  isPlaced = false;
  submitError = '';
  placedOrderCode = '';

  readonly checkoutForm;

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private fb: FormBuilder,
    private authService: AuthLoginService,
    private mediaService: AdvertMediaService,
    private paymentService: PaymentService
  ) {
    this.checkoutForm = this.fb.group({
      billingName: ['', Validators.required],
      billingEmail: ['', [Validators.required, Validators.email]],
      billingAddress: ['', Validators.required],
      paymentMethod: ['card', Validators.required],
      acceptTerms: [false, Validators.requiredTrue]
    });
  }

  ngOnInit(): void {
    const id = Number(this.route.snapshot.paramMap.get('advertId') || 0);
    this.advertId = Number.isFinite(id) && id > 0 ? Math.trunc(id) : 0;

    if (this.advertId <= 0) {
      this.router.navigate(['/404']);
      return;
    }

    if (!this.authService.loggedIn()) {
      this.router.navigate(['/auth/login'], {
        queryParams: { returnUrl: this.router.url }
      });
      return;
    }

    const draft = this.mediaService.getDraft();

    // A refresh drops the in-memory draft, so send them back to choose again.
    if (!draft || draft.advertId !== this.advertId) {
      this.router.navigate(['/advert-media/select', this.advertId]);
      return;
    }

    this.draft = draft;
    this.selectedPackage = this.mediaService.getPackage(draft.requestType, draft.packageId);

    this.checkoutForm.patchValue({
      billingName: draft.contactName,
      billingEmail: draft.contactEmail
    });

    this.loadCatalogPrice(draft.packageId);
  }

  get currencySymbol(): string {
    return this.serverCurrency || this.draft?.currencySymbol || MEDIA_PRICE_CURRENCY;
  }

  get isVideoOrder(): boolean {
    return this.draft?.requestType === 'MarketingVideo';
  }

  get isCardPayment(): boolean {
    return this.checkoutForm.value.paymentMethod === 'card';
  }

  /** Back link points at whichever request page produced the draft. */
  get editRoute(): string[] {
    return ['/advert-media', this.isVideoOrder ? 'video' : '360', String(this.advertId)];
  }

  get total(): number {
    return this.serverPrice ?? this.selectedPackage?.price ?? 0;
  }

  get payButtonLabel(): string {
    if (this.isSubmitting) {
      return this.isCardPayment ? 'Redirecting to Stripe...' : 'Placing order...';
    }

    return this.isCardPayment
      ? `Pay ${this.currencySymbol} ${this.total.toLocaleString()} with card`
      : 'Place order and invoice me';
  }

  isInvalid(controlName: string): boolean {
    const control = this.checkoutForm.get(controlName);
    return !!control && control.invalid && (control.dirty || control.touched);
  }

  formatDate(value: string): string {
    const date = new Date(String(value || '').trim());
    if (Number.isNaN(date.getTime())) {
      return 'Not set';
    }

    return date.toLocaleDateString('en-GB', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    });
  }

  placeOrder(): void {
    this.checkoutForm.markAllAsTouched();

    if (this.isSubmitting) {
      return;
    }

    // Each of these used to return silently, so a blocked checkout looked like a
    // dead button with nothing to go on. Say which one stopped it instead.
    if (this.checkoutForm.invalid) {
      this.submitError = 'Please complete the billing details above.';
      return;
    }

    if (!this.draft) {
      this.submitError = 'This order was lost, probably by a refresh. Please choose the package again.';
      return;
    }

    if (!this.selectedPackage) {
      this.submitError = `The ${this.draft.serviceName || 'selected'} package could not be matched (${this.draft.packageId}).`;
      return;
    }

    if (this.catalogError) {
      this.submitError = this.catalogError;
      return;
    }

    const useCard = this.isCardPayment;
    const payload: BuyNowInput = {
      BillingName: String(this.checkoutForm.value.billingName || '').trim(),
      BillingEmail: String(this.checkoutForm.value.billingEmail || '').trim(),
      BillingPhone: this.draft.contactPhone || null,
      BillingAddress: String(this.checkoutForm.value.billingAddress || '').trim(),
      PaymentMethod: useCard ? PaymentMethodCode.Card : PaymentMethodCode.Invoice,
      Item: {
        ProductCode: this.draft.packageId,
        Quantity: 1,
        AdvertId: this.draft.advertId,
        VideoStyle: this.isVideoOrder ? this.draft.videoStyleId : null,
        PreferredDate: this.draft.preferredDate || null,
        ContactName: this.draft.contactName,
        ContactPhone: this.draft.contactPhone,
        ContactEmail: this.draft.contactEmail,
        Notes: this.draft.accessNotes || null
      }
    };

    this.isSubmitting = true;
    this.submitError = '';

    if (useCard) {
      this.startStripeCheckout(payload);
      return;
    }

    // Invoice is the only path that books an order up front, because there is no
    // payment step to wait on.
    this.paymentService.buyNow(payload).subscribe({
      next: (order) => {
        this.isSubmitting = false;

        if (!order || !order.id) {
          this.submitError = 'The order could not be created. Please try again.';
          return;
        }

        this.placedOrderCode = order.orderCode;
        this.isPlaced = true;
        this.mediaService.clearDraft();
      },
      error: (error) => {
        this.isSubmitting = false;
        this.submitError = this.readError(error, 'Failed to place this order.');
      }
    });
  }

  /**
   * Hands the buyer to Stripe's hosted page. Nothing is written here: the order is
   * created when Stripe confirms the payment, so a cancelled checkout leaves no
   * half finished order.
   */
  private startStripeCheckout(payload: BuyNowInput): void {
    this.paymentService.startCheckout(payload).subscribe({
      next: (session) => {
        if (!session?.url) {
          this.isSubmitting = false;
          this.submitError = 'Stripe did not return a checkout page. Please try again.';
          return;
        }

        // The draft is kept until the payment is confirmed, so a cancelled
        // checkout comes back to a filled in form rather than a blank one.
        window.location.href = session.url;
      },
      error: (error) => {
        this.isSubmitting = false;
        this.submitError = this.readError(error, 'Could not start the card payment.');
      }
    });
  }

  private loadCatalogPrice(productCode: string): void {
    this.paymentService.getProductByCode(productCode).subscribe({
      next: (product) => {
        if (!product) {
          this.catalogError = `This package is not in the catalogue yet (${productCode}).`;
          return;
        }

        this.serverPrice = product.unitPrice;
        this.serverCurrency = product.currency || MEDIA_PRICE_CURRENCY;
        this.catalogError = '';
      },
      error: () => {
        this.catalogError = 'Live pricing is unavailable right now. Please try again shortly.';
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
