import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { environment } from '../../../environments/environment';

/** One row of the address autocomplete. */
export interface AddressSuggestion {
  /** The row this came from, so selecting it reuses the address rather than duplicating it. */
  id: number;

  /** Unit, street, address line, city, district, province — one line. */
  displayName: string;

  unit?: string | null;
  street?: string | null;

  /** The address line, where the row carries one. */
  name?: string | null;

  cityName?: string | null;
  cityId?: number | null;
  district?: string | null;
  stateOrProvince?: string | null;
  postalCode?: string | null;
  country?: string | null;

  /** Where the pin sits, when anyone has placed one. Null is common. */
  lat?: string | null;
  long?: string | null;
}

export interface AddressSuggestionResult {
  suggestions: AddressSuggestion[];

  /**
   * False when the index could not be reached.
   *
   * The difference matters on screen: "no address matches" invites another
   * spelling, "the search is down" invites entering it by hand. Showing the
   * first when the second is true sends people round in circles.
   */
  isAvailable: boolean;
}

/** What is already recorded at an address, if anything. */
export interface ExistingProperty {
  id: number;
  name?: string | null;
  description?: string | null;
  propertyType?: string | null;
  bedRooms?: number | null;
  bathRooms?: number | null;
  squareFeet?: number | null;
  squareMeter?: number | null;
  landSize?: number | null;
  yearBuilt?: number | null;
  noOfStories?: number | null;
  createdOn: string;
  images: string[];

  /** How many adverts already point at it. */
  advertCount: number;
}

export interface PropertyAtAddress {
  addressId: number;
  exists: boolean;
  property?: ExistingProperty | null;
}

/**
 * The address book, as the advert form uses it.
 *
 * Backed by Elasticsearch, which holds every address anyone has entered - so
 * the second person to list a flat in a building types two characters and finds
 * the address the first person typed in full. A new address is written to the
 * index as the advert saves rather than on the five-minute sync, so it is
 * findable immediately.
 *
 * The URL comes from the environment. It used to be a hardcoded
 * http://localhost:7002, which bypassed the gateway and could only ever have
 * worked on the machine it was written on.
 */
@Injectable({ providedIn: 'root' })
export class AddressSearchService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.addressUrl}AddressSearch/`;

  /**
   * Suggestions for what has been typed so far.
   *
   * A failure resolves to "unavailable" rather than throwing: somebody is
   * mid-word, and an error dialog over a typeahead is never the right answer.
   */
  suggest(term: string, size = 10): Observable<AddressSuggestionResult> {
    const text = String(term || '').trim();

    if (text.length < 2) {
      return of({ suggestions: [], isAvailable: true });
    }

    return this.http
      .post<any>(`${this.url}SearchAddress?size=${size}`, { Address: text })
      .pipe(
        map((response) => this.content(response) as AddressSuggestionResult),
        map((value) => value ?? { suggestions: [], isAvailable: false }),
        map((value) => ({
          suggestions: value.suggestions ?? [],
          isAvailable: value.isAvailable !== false
        })),
        catchError(() => of({ suggestions: [], isAvailable: false }))
      );
  }

  /**
   * Whether a property is already recorded at this address.
   *
   * Asked when somebody picks an address, so they can be told before
   * describing a house that is already described. Needs a session - it says
   * something about a specific address that the anonymous search deliberately
   * does not.
   */
  propertyAt(addressId: number): Observable<PropertyAtAddress | null> {
    if (!addressId || addressId <= 0) {
      return of(null);
    }

    // x-optional-auth marks this as a lookup nobody is waiting on.
    //
    // Without it a 401 here runs the session-recovery path in the error
    // interceptor: refresh the token, retry, and if the retry is refused too,
    // clear every auth key and redirect to /unauthorized. That is the right
    // response for a page somebody is waiting on and the wrong one for a
    // background question - it signed people out mid-form when this endpoint
    // was unreachable.
    return this.http
      .get<any>(`${this.url}PropertyAt/${addressId}`, {
        headers: { 'x-optional-auth': '1' }
      })
      .pipe(
        map((response) => this.content(response) as PropertyAtAddress),

        // Null, not an error. Failing to ask "is a property already here?"
        // costs the offer to prefill and nothing else - the advert endpoint
        // reuses the property at an address either way, as it always has.
        catchError(() => of(null))
      );
  }

  private content = (response: any): any =>
    response?.responseBody?.content ?? response?.ResponseBody?.Content ?? null;
}
