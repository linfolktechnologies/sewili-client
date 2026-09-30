import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, of } from 'rxjs';
import { catchError, map, shareReplay, switchMap } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import { I18nService } from '../i18n/i18n.service';

/**
 * A place, carrying both spellings of its name.
 *
 * `name` is what the reader sees, in whatever language the site is set to.
 * `nameEn` is the English name and never changes, so it is what forms submit
 * and what gets stored. Keeping them apart is the whole point: if an advert
 * saved "කොළඹ 3" because the person filling the form was reading Sinhala, that
 * advert would be unfindable to everyone else.
 */
export interface LocationOption {
  name: string;
  nameEn: string;
  [key: string]: any;
}

@Injectable({
  providedIn: 'root'
})
export class MasterLocationService {
  private baseUrl = `${environment.addressUrl}MasterLocation`;
  private readonly i18n = inject(I18nService);

  /**
   * Each list fetched once and kept for the life of the page.
   *
   * These dropdowns filter as you type, and every keystroke used to fetch the
   * whole list again only to narrow it here. Provinces, districts and cities
   * do not change while somebody is filling in a form, so the list is fetched
   * on first use and every keystroke after that filters what is already held.
   *
   * Keyed by language as well as by place, because the names come back
   * translated: switching the site to Sinhala has to fetch the Sinhala names
   * rather than keep showing the English ones.
   */
  private readonly lists = new Map<string, Observable<LocationOption[]>>();

  constructor(private http: HttpClient) { }

  private cached(key: string, fetch: () => Observable<LocationOption[]>): Observable<LocationOption[]> {
    const fullKey = `${this.i18n.current()}|${key}`;
    const held = this.lists.get(fullKey);

    if (held) {
      return held;
    }

    const request = fetch().pipe(
      // A failure is not kept. Holding on to it would leave the dropdown
      // empty until the page is reloaded, when the next attempt might well
      // have worked.
      catchError((error) => {
        this.lists.delete(fullKey);
        throw error;
      }),
      shareReplay(1)
    );

    this.lists.set(fullKey, request);
    return request;
  }

  // The language is not passed explicitly: the HTTP interceptor puts it on
  // every request as Accept-Language, so these stay language-agnostic.

  getProvinces(term: string = ''): Observable<LocationOption[]> {
    return this.cached('provinces', () =>
      this.http.get<any>(`${this.baseUrl}/GetProvinces`).pipe(
        map(res => this.extractEntities(res)
          .map((p: any) => this.toOption(p, p.provinceName, p.provinceNameEn)))
      )
    ).pipe(map(entities => this.filterByTerm(entities, term)));
  }

  searchDistricts(provinceName: string, term: string = ''): Observable<LocationOption[]> {
    if (!provinceName) return of([]);
    return this.cached(`districts|${provinceName}`, () =>
      this.http
        .get<any>(`${this.baseUrl}/SearchDistricts?provinceName=${encodeURIComponent(provinceName)}`)
        .pipe(
          map(res => this.extractEntities(res)
            .map((d: any) => this.toOption(d, d.districtName, d.districtNameEn))
            .filter((d: LocationOption) => !!d.name))
        )
    ).pipe(map(entities => this.filterByTerm(entities, term)));
  }

  // Uses the existing SearchCity endpoint
  searchCities(provinceName: string, districtName: string, term: string = ''): Observable<LocationOption[]> {
    if (!provinceName || !districtName) return of([]);

    // The whole district, not the first page of it. This used to ask for 50
    // and filter those as you typed - but Gampaha has 132 cities and
    // Kurunegala 256, so any town past the fiftieth alphabetically could not
    // be found at all. The largest district is a few hundred names, well
    // within one response.
    const body = {
      Filters: {
        Province: provinceName,
        District: districtName
      },
      Paging: {
        PageNo: 1,
        PageSize: 1000
      },
      Sorting: [
        {
          ColumnName: "Name",
          SortOrder: "asc"
        }
      ]
    };
    return this.cached(`cities|${provinceName}|${districtName}`, () =>
      this.http.post<any>(`${this.baseUrl}/SearchCity`, body).pipe(
        map(res => this.extractEntities(res)
          .map((c: any) => this.toOption(c, c.cityName, c.cityNameEn))
          .filter((c: LocationOption) => !!c.name))
      )
    ).pipe(map(entities => this.filterByTerm(entities, term)));
  }

  /**
   * Cities by name alone, with no province or district to narrow them.
   *
   * searchCities above answers nothing without both, which is right for the
   * cascading form it was written for - a district cannot be chosen before its
   * province. The multi-select on the search panel is not that form: somebody
   * picking three towns to compare should not have to name a province first,
   * and may well pick towns in different provinces.
   *
   * The endpoint already supports it - its City filter is an ILIKE, and
   * province and district are skipped when empty - so this is the same call
   * with fewer arguments rather than anything new on the server.
   */
  searchCitiesByName(term: string = '', pageSize = 30): Observable<LocationOption[]> {
    const body = {
      Filters: { City: (term || '').trim() },
      Paging: { PageNo: 1, PageSize: pageSize },
      Sorting: [{ ColumnName: 'Name', SortOrder: 'asc' }]
    };

    return this.http.post<any>(`${this.baseUrl}/SearchCity`, body).pipe(
      switchMap(res => {
        const entities = this.extractEntities(res)
          .map((c: any) => this.toOption(c, c.cityName, c.cityNameEn))
          .filter((c: LocationOption) => !!c.name);

        return of(entities);
      })
    );
  }

  private toOption(row: any, localized: any, english: any): LocationOption {
    const name = String(localized ?? row?.name ?? '').trim();

    return {
      ...row,
      name,
      // Falls back to the display name so an endpoint that has not been
      // updated yet still yields a usable value rather than an empty one.
      nameEn: String(english ?? name).trim()
    };
  }

  /**
   * Local typeahead filtering, across both spellings. Someone reading the site
   * in Tamil may well still type "Colombo", and someone reading it in English
   * may paste a Sinhala name from a listing; both should narrow the list.
   */
  private filterByTerm(entities: LocationOption[], term: string): LocationOption[] {
    const needle = (term || '').trim().toLowerCase();

    if (!needle) {
      return entities;
    }

    return entities.filter(
      (e) =>
        e.name?.toLowerCase().includes(needle) || e.nameEn?.toLowerCase().includes(needle)
    );
  }

  private extractEntities(res: any): any[] {
    if (Array.isArray(res)) {
      return res;
    }

    const content = res?.responseBody?.content ?? res?.content ?? res;
    if (Array.isArray(content?.entities)) {
      return content.entities;
    }

    if (Array.isArray(content?.items)) {
      return content.items;
    }

    if (Array.isArray(content)) {
      return content;
    }

    return [];
  }
}
