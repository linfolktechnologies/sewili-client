import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { environment } from '../../../environments/environment';

/** One promotion a seller can buy for a single advert. */
export interface AdvertFeatureOption {
  productCode: string;
  name: string;
  tagline: string | null;
  description: string | null;
  price: number;
  currency: string;

  /** How long the promotion runs once it starts. */
  runsForDays: number;

  isPopular: boolean;

  /** FeaturedBatch, Urgent, Spotlight or Showcase. Decided by the server. */
  featureType: string;
}

/** What an advert is carrying now, if anything. */
export interface AdvertFeatureState {
  advertId: number;
  isFeatured: boolean;
  featureType: string | null;
  featuredUntil: string | null;
}

/**
 * Promotions for a single advert.
 *
 * The options are a price list and are readable by anybody; what an advert
 * currently carries is not, and is scoped to its owner by the server.
 */
@Injectable({ providedIn: 'root' })
export class AdvertFeatureService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.advertUrl}adverts/features/`;

  /**
   * The promotions on offer.
   *
   * An empty list rather than an error: this is one optional step in the middle
   * of posting a property, and a price list that failed to load should not stop
   * somebody finishing their advert.
   */
  getOptions(): Observable<AdvertFeatureOption[]> {
    return this.http.get<any>(`${this.url}options`).pipe(
      map((response) => (response?.responseBody?.content ?? []) as AdvertFeatureOption[]),
      catchError(() => of([] as AdvertFeatureOption[]))
    );
  }

  getCurrent(advertId: number): Observable<AdvertFeatureState | null> {
    return this.http.get<any>(`${this.url}current?advertId=${advertId}`).pipe(
      map((response) => (response?.responseBody?.content ?? null) as AdvertFeatureState | null),
      catchError(() => of(null))
    );
  }
}
