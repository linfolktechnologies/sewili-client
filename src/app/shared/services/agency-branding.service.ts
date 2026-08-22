import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, of } from 'rxjs';
import { catchError, map, shareReplay, tap } from 'rxjs/operators';
import { environment } from '../../../environments/environment';

export interface AgencyBranding {
  agentId: number;
  agentName: string;

  /** True when the "agency" is really one private seller. */
  isStandalone: boolean;

  domainVerified: boolean;
  profileImage?: string | null;
  coverImage?: string | null;
  logoImage?: string | null;
  watermarkImage?: string | null;
  colorCode?: string | null;
}

/**
 * The branding of the agency the signed-in user belongs to.
 *
 * Fetched once and shared. Several unrelated places need it - the watermark on
 * an upload, the cover on a profile - and none of them should each be making
 * their own call for the same four URLs.
 *
 * Null is the ordinary case, not an error: most people are not in an agency,
 * and a private seller has one with nothing set.
 */
@Injectable({ providedIn: 'root' })
export class AgencyBrandingService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.userUrl}agency/branding`;

  readonly branding = signal<AgencyBranding | null>(null);

  /** The mark to stamp on uploads, or null to keep the platform's own. */
  readonly watermark = computed(() => this.branding()?.watermarkImage || null);

  readonly cover = computed(() => this.branding()?.coverImage || null);
  readonly logo = computed(() => this.branding()?.logoImage || null);

  private inFlight?: Observable<AgencyBranding | null>;

  /**
   * Loads it, or hands back what is already loading. Callers can fire this from
   * ngOnInit without coordinating with each other.
   */
  load(): Observable<AgencyBranding | null> {
    if (this.branding()) {
      return of(this.branding());
    }

    if (!this.inFlight) {
      this.inFlight = this.http.get<any>(this.url).pipe(
        map((response) => (response?.responseBody?.content as AgencyBranding) ?? null),
        tap((branding) => this.branding.set(branding)),
        catchError(() => {
          // Signed out, or no agency. Either way there is nothing to brand, and
          // this must never be the reason an upload or a profile page fails.
          this.branding.set(null);
          return of(null);
        }),
        shareReplay({ bufferSize: 1, refCount: false })
      );
    }

    return this.inFlight;
  }

  /** After the console changes an image, so the rest of the site catches up. */
  reload(): Observable<AgencyBranding | null> {
    this.branding.set(null);
    this.inFlight = undefined;
    return this.load();
  }
}
