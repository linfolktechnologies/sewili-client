import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import { ResponseModel } from '../../shared/models/response.mode';

/** Matches AdvertMediaRequestType on the API. */
export type AdvertMediaRequestType = '360Video' | 'MarketingVideo';

export interface AdvertMediaPackage {
  id: string;
  name: string;
  tagline: string;
  /** Placeholder pricing - change these numbers to set the real rates. */
  price: number;
  turnaroundDays: number;
  /** Floor area for a tour, run time for a video. */
  scope: string;
  highlights: string[];
  isPopular: boolean;
}

export interface MarketingVideoStyle {
  id: string;
  name: string;
  icon: string;
  summary: string;
  bestFor: string;
}

/** Contact details of the signed in user, used to prefill the request forms. */
export interface AdvertMediaContactDefaults {
  fullName: string;
  email: string;
  phone: string;
}

/** What a request form collects before the buyer moves to checkout. */
export interface AdvertMediaDraft {
  advertId: number;
  advertTitle: string;
  currencySymbol: string;
  requestType: AdvertMediaRequestType;
  serviceName: string;
  packageId: string;
  videoStyleId: string;
  videoStyleName: string;
  contactName: string;
  contactPhone: string;
  contactEmail: string;
  preferredDate: string;
  /** Crew local label for the chosen slot, e.g. "Mon, 18 Aug, 09:00 - 11:00". */
  preferredSlotLabel: string;

  /**
   * The hold taken when the slot was picked. Carried to checkout so it reuses
   * the same reservation instead of trying to take a second one.
   */
  holdBookingId?: number;

  /** When the hold lapses, so checkout can warn if it already has. */
  holdExpiresOn?: string;

  accessNotes: string;
}

export interface SubmitAdvertMediaRequestDto {
  AdvertId: number;
  RequestType: AdvertMediaRequestType;
  PackageId: string;
  PackageName: string;
  VideoStyle: string;
  Amount: number;
  ContactName: string;
  ContactPhone: string;
  ContactEmail: string;
  PreferredDate: string;
  AccessNotes: string;
  BillingName: string;
  BillingEmail: string;
  BillingAddress: string;
  PaymentMethod: string;
}

/** Media capture packages are billed in Sri Lankan rupees. */
export const MEDIA_PRICE_CURRENCY = 'LKR';

/** Public Matterport sample tour shown as the worked example. */
export const MEDIA_360_EXAMPLE_TOUR_URL = 'https://my.matterport.com/show/?m=LYrG3uZqPFM';

/**
 * Sample marketing video to embed on the video page. Leave empty to hide the
 * player section; set it to a video embed URL to show a worked example.
 */
export const MARKETING_VIDEO_EXAMPLE_URL = '';

@Injectable({
  providedIn: 'root',
})
export class AdvertMediaService {
  readonly tourPackages: AdvertMediaPackage[] = [
    {
      id: 'tour-essential',
      name: 'Essential',
      tagline: 'Apartments and small units',
      price: 24500,
      turnaroundDays: 2,
      scope: 'Up to 1,200 sq ft',
      highlights: [
        'Full 360° walkthrough of every room',
        'Interactive dollhouse and floor plan view',
        'Hosted tour link for your advert'
      ],
      isPopular: false
    },
    {
      id: 'tour-standard',
      name: 'Standard',
      tagline: 'Most houses and townhouses',
      price: 39500,
      turnaroundDays: 3,
      scope: 'Up to 2,500 sq ft',
      highlights: [
        'Everything in Essential',
        'Measured floor plan with room dimensions',
        '12 high resolution still photos',
        'Guided highlight reel for social posts'
      ],
      isPopular: true
    },
    {
      id: 'tour-premium',
      name: 'Premium',
      tagline: 'Large or luxury properties',
      price: 58000,
      turnaroundDays: 4,
      scope: 'Up to 5,000 sq ft',
      highlights: [
        'Everything in Standard',
        'Exterior and garden capture',
        'Twilight hero shot',
        'Priority next day scheduling'
      ],
      isPopular: false
    }
  ];

  readonly videoPackages: AdvertMediaPackage[] = [
    {
      id: 'video-highlight',
      name: 'Highlight',
      tagline: 'A fast, punchy listing film',
      price: 32000,
      turnaroundDays: 3,
      scope: '45 to 60 second run time',
      highlights: [
        'Half day shoot at the property',
        'Licensed music and colour grade',
        'Landscape cut plus a vertical cut for socials'
      ],
      isPopular: false
    },
    {
      id: 'video-feature',
      name: 'Feature',
      tagline: 'The full property story',
      price: 48000,
      turnaroundDays: 4,
      scope: '90 second run time',
      highlights: [
        'Everything in Highlight',
        'Agent or owner piece to camera',
        'On screen captions and titles',
        'Three social cut downs'
      ],
      isPopular: true
    },
    {
      id: 'video-signature',
      name: 'Signature',
      tagline: 'Premium and prestige listings',
      price: 72000,
      turnaroundDays: 5,
      scope: '2 to 3 minute run time',
      highlights: [
        'Everything in Feature',
        'Aerial drone coverage',
        'Twilight and lifestyle scenes',
        'Neighbourhood segment',
        'Priority scheduling'
      ],
      isPopular: false
    }
  ];

  readonly videoStyles: MarketingVideoStyle[] = [
    {
      id: 'cinematic',
      name: 'Cinematic',
      icon: 'mdi-movie-filter-outline',
      summary: 'Gimbal moves, shallow depth of field, a graded look and a music bed. The property is filmed like a location, not a walkthrough.',
      bestFor: 'Premium and prestige listings'
    },
    {
      id: 'casual',
      name: 'Casual walkthrough',
      icon: 'mdi-hand-wave-outline',
      summary: 'Handheld, natural light and an agent talking as they move through the rooms. Feels like a private viewing rather than an ad.',
      bestFor: 'Rentals and quick turnarounds'
    },
    {
      id: 'demonstration',
      name: 'Demonstration',
      icon: 'mdi-gesture-tap-button',
      summary: 'Feature by feature coverage: storage, appliances, smart home, solar, parking. Every practical question answered on camera.',
      bestFor: 'New builds and renovated homes'
    },
    {
      id: 'lifestyle',
      name: 'Lifestyle and neighbourhood',
      icon: 'mdi-map-marker-radius-outline',
      summary: 'The property plus the streets around it: cafes, schools, transport and parks, so buyers can picture the daily routine.',
      bestFor: 'Out of area and overseas buyers'
    },
    {
      id: 'social',
      name: 'Social reel',
      icon: 'mdi-cellphone-play',
      summary: 'Vertical, 30 to 45 seconds, captioned, with the hook in the first three seconds so it survives the scroll.',
      bestFor: 'Paid social and reels'
    }
  ];

  /**
   * The draft survives the round trip to Stripe's hosted checkout, which reloads
   * the app and would otherwise wipe it. Session storage clears itself when the
   * tab closes, and it holds no payment details.
   */
  private static readonly DRAFT_STORAGE_KEY = 'sewili.advert-media.draft';

  private draft: AdvertMediaDraft | null = null;

  private advertUrl = environment.advertUrl + 'Adverts/';

  constructor(private http: HttpClient) { }

  /**
   * Which of the 360 tour and the marketing video this advert already has on
   * order. Each can be ordered once per advert; the server refuses a second
   * one either way, this is so the page can say so first. Nothing taken on an
   * error, so a failed check never blocks an order the server would accept.
   */
  getTaken(advertId: number): Observable<{ has360: boolean; hasVideo: boolean }> {
    return this.http
      .get<any>(`${environment.paymentUrl}payments/mediaTaken`, { params: { advertId: String(advertId) } })
      .pipe(
        map((r) => {
          const c = r?.responseBody?.content ?? r?.ResponseBody?.Content ?? {};
          return { has360: c.has360 === true, hasVideo: c.hasVideo === true };
        }),
        catchError(() => of({ has360: false, hasVideo: false }))
      );
  }

  isTaken(taken: { has360: boolean; hasVideo: boolean }, requestType: AdvertMediaRequestType): boolean {
    return requestType === '360Video' ? taken.has360 : taken.hasVideo;
  }

  getPackages(requestType: AdvertMediaRequestType): AdvertMediaPackage[] {
    return requestType === 'MarketingVideo' ? this.videoPackages : this.tourPackages;
  }

  getPackage(requestType: AdvertMediaRequestType, packageId: string): AdvertMediaPackage | null {
    return this.getPackages(requestType).find((item) => item.id === packageId) ?? null;
  }

  getStartingPrice(requestType: AdvertMediaRequestType): number {
    const prices = this.getPackages(requestType).map((item) => item.price);
    return prices.length > 0 ? Math.min(...prices) : 0;
  }

  getVideoStyle(styleId: string): MarketingVideoStyle | null {
    return this.videoStyles.find((item) => item.id === styleId) ?? null;
  }

  getServiceName(requestType: AdvertMediaRequestType): string {
    return requestType === 'MarketingVideo' ? 'Marketing video' : '360 virtual tour';
  }

  setDraft(draft: AdvertMediaDraft): void {
    this.draft = draft;

    try {
      sessionStorage.setItem(AdvertMediaService.DRAFT_STORAGE_KEY, JSON.stringify(draft));
    } catch {
      // Storage full or blocked: the in-memory copy still covers the normal flow.
    }
  }

  getDraft(): AdvertMediaDraft | null {
    if (this.draft) {
      return this.draft;
    }

    try {
      const raw = sessionStorage.getItem(AdvertMediaService.DRAFT_STORAGE_KEY);
      this.draft = raw ? JSON.parse(raw) as AdvertMediaDraft : null;
    } catch {
      this.draft = null;
    }

    return this.draft;
  }

  clearDraft(): void {
    this.draft = null;

    try {
      sessionStorage.removeItem(AdvertMediaService.DRAFT_STORAGE_KEY);
    } catch {
      // Nothing to do; the in-memory copy is already gone.
    }
  }

  submitRequest(payload: SubmitAdvertMediaRequestDto): Observable<ResponseModel> {
    return this.http.post<ResponseModel>(this.advertUrl + 'RequestMappingOrVideo', payload, {
      headers: new HttpHeaders({ 'x-skip-404-redirect': '1' })
    });
  }

  /**
   * Reads the signed in user's contact details from storage, in the same order the
   * profile page resolves them. Anything missing comes back empty so the caller
   * can leave that field for the user to fill.
   */
  getCurrentUserContact(): AdvertMediaContactDefaults {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { fullName: '', email: '', phone: '' };
    }

    const authUser = this.readStoredAuthUser();

    const firstName = this.firstNonEmpty(
      localStorage.getItem('firstName'),
      authUser?.firstName,
      authUser?.given_name
    );
    const lastName = this.firstNonEmpty(
      localStorage.getItem('lastName'),
      authUser?.lastName,
      authUser?.family_name
    );

    return {
      fullName: this.firstNonEmpty(
        localStorage.getItem('fullName'),
        [firstName, lastName].filter(Boolean).join(' '),
        localStorage.getItem('userName'),
        authUser?.fullName,
        authUser?.userName,
        authUser?.username
      ),
      email: this.firstNonEmpty(
        localStorage.getItem('email'),
        authUser?.email,
        authUser?.emailAddress
      ),
      phone: this.firstNonEmpty(
        localStorage.getItem('phone'),
        authUser?.phoneNumber,
        authUser?.phone,
        authUser?.mobilePhone
      )
    };
  }

  private firstNonEmpty(...values: Array<string | null | undefined>): string {
    for (const value of values) {
      const candidate = String(value ?? '').trim();
      if (candidate && candidate.toLowerCase() !== 'null' && candidate.toLowerCase() !== 'undefined') {
        return candidate;
      }
    }

    return '';
  }

  getAdvertTitle(advert: any): string {
    return String(advert?.title ?? advert?.Title ?? '').trim() || 'Your advert';
  }

  /** Only the advert creator may order media for it. */
  isAdvertOwner(advert: any): boolean {
    const currentTokens = this.getCurrentUserTokens();
    const ownerTokens = this.getAdvertOwnerTokens(advert);

    return currentTokens.length > 0
      && ownerTokens.length > 0
      && ownerTokens.some((token) => currentTokens.includes(token));
  }

  private getCurrentUserTokens(): string[] {
    if (typeof window === 'undefined' || !window.localStorage) {
      return [];
    }

    const authUser = this.readStoredAuthUser();
    return this.normalizeTokens([
      authUser?.id,
      authUser?.Id,
      authUser?.userId,
      authUser?.UserId,
      authUser?.documentId,
      authUser?.DocumentId,
      authUser?.userName,
      authUser?.username,
      authUser?.userCode,
      authUser?.email,
      localStorage.getItem('documentId'),
      localStorage.getItem('userName'),
      localStorage.getItem('email'),
      sessionStorage.getItem('documentId'),
      sessionStorage.getItem('userName')
    ]);
  }

  private getAdvertOwnerTokens(advert: any): string[] {
    const ad = advert || {};
    const property = ad.property || {};
    const postedUser = ad.postedUser || ad.PostedUser || {};

    return this.normalizeTokens([
      ad.createdBy,
      ad.CreatedBy,
      ad.createdByUserName,
      ad.createdByUserId,
      ad.postedUserId,
      ad.userId,
      property.createdBy,
      postedUser.id,
      postedUser.Id,
      postedUser.documentId,
      postedUser.userName,
      postedUser.username,
      postedUser.userCode,
      postedUser.email
    ]);
  }

  private normalizeTokens(values: any[]): string[] {
    const tokens: string[] = [];
    for (const value of values) {
      const token = String(value ?? '').trim().toLowerCase();
      if (token && token !== '0' && token !== 'null' && token !== 'undefined' && !tokens.includes(token)) {
        tokens.push(token);
      }
    }
    return tokens;
  }

  private readStoredAuthUser(): any {
    const raw = localStorage.getItem('authUser') || sessionStorage.getItem('authUser');
    if (!raw) {
      return null;
    }

    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }
}
