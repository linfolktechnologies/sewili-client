import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { environment } from '../../../environments/environment';

/**
 * Records that someone looked at a listing.
 *
 * Fire and forget. Nothing on the page depends on the result, and a listing
 * must never fail to open because a counter could not be written - so every
 * error is swallowed here rather than surfaced.
 *
 * Anonymous callers count too: most people browsing have not signed in, and a
 * listing's reach is mostly them. The API decides what counts as a repeat
 * visit; this only reports that a page was opened.
 */
@Injectable({ providedIn: 'root' })
export class AdvertViewService {
  private readonly http = inject(HttpClient);

  /** Guards against a component re-initialising and reporting the same page twice. */
  private readonly reported = new Set<string>();

  track(advertId: string | number | null | undefined): void {
    const id = String(advertId ?? '').trim();

    if (!id || this.reported.has(id)) {
      return;
    }

    this.reported.add(id);

    this.http
      .post(`${environment.userUrl}adverts/${encodeURIComponent(id)}/view`, {})
      .pipe(catchError(() => of(null)))
      .subscribe();
  }
}
