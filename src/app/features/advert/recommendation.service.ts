import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, map, of } from 'rxjs';
import { environment } from '../../../environments/environment';

/**
 * One recommended advert, exactly as the cache holds it.
 *
 * Smaller than a search result on purpose - the server keeps a stripped card in
 * Redis so a recommendation costs no database work, and this is that card.
 */
export interface RecommendedAd {
  id: number;
  title: string;
  price: number;
  maxPrice: number | null;
  suburb: string | null;
  district: string | null;
  propertyType: string | null;
  bedrooms: number | null;
  bathrooms: number | null;
  area: number | null;
  lat: number | null;
  lng: number | null;
  image: string | null;
  listingType: string;
  isAuction: boolean;
  agentName: string | null;
  agentLogo: string | null;
  agentColor: string | null;
  featureType: string | null;
  isFeatured: boolean;

  /** A sample listing; the card labels it. */
  isDemo?: boolean;
  updatedAt: string;
}

export interface RecommendationQuery {
  count?: number;
  listingType?: string | null;
  suburb?: string | null;
  district?: string | null;

  /** Already on the visitor's screen. Recommending those looks broken. */
  excludeIds?: number[];

  /** False while only prefetching, so an unrendered strip teaches nothing. */
  markShown?: boolean;
}

/** What a visitor just did. The server turns these into a taste profile. */
export type TasteAction = 'view' | 'click' | 'save' | 'search' | 'dismiss' | 'enquire';

export interface TasteSignal {
  action: TasteAction;
  advertId?: number | null;
  suburb?: string | null;
  district?: string | null;
  propertyType?: string | null;
  bedrooms?: number | null;
  listingType?: string | null;
  price?: number | null;
}

/**
 * Recommendations, and the signals that shape them.
 *
 * Every call here fails quietly. Recommendations decorate a page that already
 * works without them, so a request that does not come back should cost the
 * visitor a strip of suggestions and nothing else - never an error, and never a
 * search that fails to render because a suggestion did.
 */
@Injectable({ providedIn: 'root' })
export class RecommendationService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.advertUrl}adverts/recommendations`;

  getRecommendations(query: RecommendationQuery = {}): Observable<RecommendedAd[]> {
    return this.http
      .post<any>(this.url, {
        count: query.count ?? 8,
        listingType: query.listingType ?? null,
        suburb: query.suburb ?? null,
        district: query.district ?? null,
        excludeIds: query.excludeIds ?? [],
        markShown: query.markShown !== false
      })
      .pipe(
        map((response) => (response?.responseBody?.content ?? []) as RecommendedAd[]),
        catchError(() => of([] as RecommendedAd[]))
      );
  }

  /**
   * Records a signal and forgets about it.
   *
   * Subscribed here rather than handed back, because every caller is a click
   * handler that has somewhere else to be. Nothing waits for this.
   */
  record(signal: TasteSignal): void {
    this.http
      .post<any>(`${this.url}/signal`, signal)
      .pipe(catchError(() => of(null)))
      .subscribe();
  }
}
