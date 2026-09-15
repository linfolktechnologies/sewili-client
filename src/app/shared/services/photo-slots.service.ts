import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ResponseModel } from '../models/response.mode';

/** How many photos an ad may have, and what more would cost. */
export interface PhotoSlotEntitlement {
  baseSlots: number;
  paidSlots: number;
  totalSlots: number;
  slotsPerPack: number;
  pricePerPack: number;
  currency: string;
  packsBought: number;
  maxPacks: number;
}

/** Slots belong to the ad once it exists, and to the draft's key before that. */
export interface PhotoSlotTarget {
  advertId?: number | null;
  submissionKey?: string | null;
}

export interface PhotoSlotCheckout {
  purchaseId: number;
  checkoutUrl: string;
}

export type PhotoSlotPurchaseStatus = 'paid' | 'pending' | 'cancelled';

export interface PhotoSlotConfirmation {
  status: PhotoSlotPurchaseStatus;
  entitlement: PhotoSlotEntitlement | null;
}

/**
 * Extra photo slots: 5 free on every ad, then packs of 5 bought through Stripe.
 *
 * The server is the authority on every number here. The defaults below are
 * only what the wizard shows when it could not ask, so a failed lookup still
 * leaves the free slots usable and the button to buy more on screen - the
 * server checks the real count when the ad is posted either way.
 */
@Injectable({ providedIn: 'root' })
export class PhotoSlotsService {
  static readonly FREE_SLOTS = 5;
  static readonly SLOTS_PER_PACK = 5;
  static readonly PRICE_PER_PACK = 1000;
  static readonly MAX_PACKS = 4;
  static readonly CURRENCY = 'LKR';

  private readonly url = environment.paymentUrl + 'photoSlots/';

  // A missing purchase or entitlement is an answer the caller handles, not a
  // page that no longer exists.
  private readonly skip404 = new HttpHeaders({ 'x-skip-404-redirect': '1' });

  constructor(private http: HttpClient) { }

  static defaultEntitlement(): PhotoSlotEntitlement {
    return {
      baseSlots: PhotoSlotsService.FREE_SLOTS,
      paidSlots: 0,
      totalSlots: PhotoSlotsService.FREE_SLOTS,
      slotsPerPack: PhotoSlotsService.SLOTS_PER_PACK,
      pricePerPack: PhotoSlotsService.PRICE_PER_PACK,
      currency: PhotoSlotsService.CURRENCY,
      packsBought: 0,
      maxPacks: PhotoSlotsService.MAX_PACKS
    };
  }

  getEntitlement(target: PhotoSlotTarget): Observable<PhotoSlotEntitlement | null> {
    const params: Record<string, string> = target.advertId
      ? { advertId: String(target.advertId) }
      : { submissionKey: String(target.submissionKey ?? '') };

    return this.http
      .get<ResponseModel>(this.url + 'entitlement', { params, headers: this.skip404 })
      .pipe(map((response) => PhotoSlotsService.readEntitlement(this.content(response))));
  }

  /**
   * Opens a Stripe checkout for more slots.
   *
   * `returnPath` is where Stripe's return page sends a web buyer afterwards:
   * the wizard, with the draft that was being worked on.
   */
  checkout(target: PhotoSlotTarget, packs: number, returnPath: string): Observable<PhotoSlotCheckout | null> {
    const body: Record<string, unknown> = { packs, client: 'web', returnPath };

    if (target.advertId) {
      body['advertId'] = target.advertId;
    } else {
      body['submissionKey'] = target.submissionKey;
    }

    return this.http
      .post<ResponseModel>(this.url + 'checkout', body, { headers: this.skip404 })
      .pipe(map((response) => {
        const content = this.content(response);
        const checkoutUrl = String(content?.checkoutUrl ?? content?.CheckoutUrl ?? '').trim();

        return checkoutUrl
          ? { purchaseId: Number(content?.purchaseId ?? content?.PurchaseId ?? 0), checkoutUrl }
          : null;
      }));
  }

  /**
   * Settles a purchase after Stripe sends the buyer back.
   *
   * The server asks Stripe for the session's state, so this is safe to call
   * again - which matters, because the webhook may already have done it.
   */
  confirm(purchaseId: number, sessionId?: string | null): Observable<PhotoSlotConfirmation | null> {
    return this.http
      .post<ResponseModel>(this.url + 'confirm', { purchaseId, sessionId: sessionId || null }, { headers: this.skip404 })
      .pipe(map((response) => {
        const content = this.content(response);

        if (!content) {
          return null;
        }

        const status = String(content.status ?? content.Status ?? '').toLowerCase();

        return {
          status: (status === 'paid' || status === 'cancelled' ? status : 'pending') as PhotoSlotPurchaseStatus,
          entitlement: PhotoSlotsService.readEntitlement(content.entitlement ?? content.Entitlement)
        };
      }));
  }

  /** Numbers coerced, and every missing one taken from the defaults. */
  static readEntitlement(raw: any): PhotoSlotEntitlement | null {
    if (!raw || typeof raw !== 'object') {
      return null;
    }

    const fallback = PhotoSlotsService.defaultEntitlement();
    const number = (value: unknown, otherwise: number): number => {
      const parsed = Number(value);
      return Number.isFinite(parsed) ? parsed : otherwise;
    };

    const baseSlots = number(raw.baseSlots ?? raw.BaseSlots, fallback.baseSlots);
    const paidSlots = number(raw.paidSlots ?? raw.PaidSlots, 0);

    return {
      baseSlots,
      paidSlots,
      totalSlots: number(raw.totalSlots ?? raw.TotalSlots, baseSlots + paidSlots),
      slotsPerPack: number(raw.slotsPerPack ?? raw.SlotsPerPack, fallback.slotsPerPack),
      pricePerPack: number(raw.pricePerPack ?? raw.PricePerPack, fallback.pricePerPack),
      currency: String(raw.currency ?? raw.Currency ?? fallback.currency),
      packsBought: number(raw.packsBought ?? raw.PacksBought, 0),
      maxPacks: number(raw.maxPacks ?? raw.MaxPacks, fallback.maxPacks)
    };
  }

  private content(response: any): any {
    return response?.responseBody?.content ?? response?.ResponseBody?.Content ?? null;
  }
}
