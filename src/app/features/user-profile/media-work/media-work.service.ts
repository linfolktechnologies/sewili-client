import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../../../../environments/environment';

/** One paid 360 tour or marketing video order on a videographer's list. */
export interface MediaWorkItem {
  requestId: number;
  requestReference: string;
  /** "360Video" or "MarketingVideo". */
  requestType: string;
  packageName: string;
  videoStyle?: string | null;
  /** pending, confirmed, captured, published or cancelled. */
  status: string;
  createdOn: string;
  preferredDate?: string | null;
  advertId: number;
  advertCode?: string | null;
  advertPublicCode?: string | null;
  advertTitle: string;
  address?: string | null;
  coverImage?: string | null;
  hasLink: boolean;
  bookingCode?: string | null;
  bookingStatus?: string | null;
  /** Sri Lanka time, "2026-10-20 09:00 - 11:00". */
  bookingWhen?: string | null;
  videographerUserId?: number | null;
  videographerName?: string | null;
  isMine: boolean;
}

export interface MediaWorkOrder extends MediaWorkItem {
  contactName: string;
  contactPhone: string;
  contactEmail: string;
  accessNotes?: string | null;
}

/** The advert as the crew opens it. Only the two links can be changed. */
export interface MediaWorkAdvert {
  advertId: number;
  advertCode?: string | null;
  advertPublicCode?: string | null;
  title: string;
  statusName: string;
  isActive: boolean;
  advertTypeName: string;
  propertyType?: string | null;
  address?: string | null;
  minimumPrice: number;
  maximumPrice?: number | null;
  rentalFrequencyName?: string | null;
  bedRooms?: number | null;
  bathRooms?: number | null;
  parkingCapacity?: number | null;
  landSize?: number | null;
  squareFeet?: number | null;
  furnishingName?: string | null;
  dateAvailableFrom?: string | null;
  description?: string | null;
  ownerName?: string | null;
  photos: string[];
  featuredVideoUrl?: string | null;
  virtualTourUrl?: string | null;
  updatedOn?: string | null;
  orders: MediaWorkOrder[];
}

export type MediaWorkScope = 'open' | 'done' | 'all';

/** Where a tour may come from. A copy for the preview; admin-api's list is the one that counts. */
export const TOUR_HOSTS = ['kuula.co', 'www.kuula.co', 'my.matterport.com'];

/**
 * A videographer's capture jobs and the two links they deliver.
 *
 * The same admin-api endpoints the console uses. They are behind
 * Admin.AttachVirtualTour, limit a videographer to their own and unassigned
 * jobs, and write nothing on the advert but the video and tour links.
 */
@Injectable({ providedIn: 'root' })
export class MediaWorkService {
  private readonly url = `${environment.adminUrl}adverts/mediaWork`;

  constructor(private http: HttpClient) { }

  list(scope: MediaWorkScope = 'open'): Observable<MediaWorkItem[]> {
    return this.http
      .get<any>(this.url, { params: { scope } })
      .pipe(map((response) => (this.content(response) ?? []) as MediaWorkItem[]));
  }

  advert(advertId: number): Observable<MediaWorkAdvert> {
    return this.http
      .get<any>(`${this.url}/advert/${advertId}`)
      .pipe(map((response) => this.content(response) as MediaWorkAdvert));
  }

  /** Empty removes a link. */
  saveLinks(advertId: number, video: string | null, tour: string | null): Observable<MediaWorkAdvert> {
    return this.http
      .post<any>(`${this.url}/links`, {
        AdvertId: advertId,
        FeaturedVideoUrl: video?.trim() || null,
        VirtualTourUrl: tour?.trim() || null
      })
      .pipe(map((response) => this.content(response) as MediaWorkAdvert));
  }

  static isTour(requestType: string | null | undefined): boolean {
    return (requestType || '').toLowerCase() === '360video';
  }

  /**
   * The address a pasted tour link or embed snippet will frame, or the i18n
   * key of why it will not. Mirrors the server so the preview shows what the
   * advert page will.
   */
  static tourSource(input: string): { src: string | null; errorKey: string | null } {
    let text = (input ?? '').trim();

    if (!text) {
      return { src: null, errorKey: null };
    }

    if (text.includes('<')) {
      const match = /\bsrc\s*=\s*(["'])(.*?)\1/is.exec(text);

      if (!match) {
        return { src: null, errorKey: 'mediaWork.tourNoSrc' };
      }

      const decoder = document.createElement('textarea');
      decoder.innerHTML = match[2];
      text = decoder.value.trim();
    }

    let url: URL;
    try {
      url = new URL(text);
    } catch {
      return { src: null, errorKey: 'mediaWork.tourNotHttps' };
    }

    if (url.protocol !== 'https:' || url.username || url.password || url.port) {
      return { src: null, errorKey: 'mediaWork.tourNotHttps' };
    }

    if (!TOUR_HOSTS.includes(url.hostname.toLowerCase())) {
      return { src: null, errorKey: 'mediaWork.tourHost' };
    }

    return { src: url.href, errorKey: null };
  }

  /** True when every comma, semicolon or line separated link is an http(s) address. */
  static videoLinksValid(input: string): boolean {
    return (input ?? '')
      .split(/[\n,;]+/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0)
      .every((link) => {
        try {
          const url = new URL(link);
          return url.protocol === 'https:' || url.protocol === 'http:';
        } catch {
          return false;
        }
      });
  }

  private content(response: any): any {
    return response?.responseBody?.content ?? response?.ResponseBody?.Content ?? null;
  }
}
