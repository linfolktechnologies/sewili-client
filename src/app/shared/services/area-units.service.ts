import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, of } from 'rxjs';
import { catchError, map, tap } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import { SessionRefreshService } from '../../core/auth/session-refresh.service';

/** How an area is written down. Mirrors the server's AreaUnit. */
export type AreaUnit = 'SquareFeet' | 'SquareMetre' | 'Perch' | 'Acre' | 'Hectare';

/**
 * Square metres in one of each.
 *
 * Square metres are the canonical unit: a property's area is stored once, in
 * metres, and written in whatever unit the reader prefers. A perch is 30¼
 * square yards exactly - 25.29, not 25.3, which over a large block is a
 * difference anyone checking will see.
 */
const SQUARE_METRES_PER: Record<AreaUnit, number> = {
  SquareFeet: 0.09290304,
  SquareMetre: 1,
  Perch: 25.29285264,

  // 4,840 square yards, which is exactly 160 perches - the check worth
  // remembering: 4046.8564224 / 25.29285264 = 160.
  Acre: 4046.8564224,
  Hectare: 10000
};

const SHORT_LABEL: Record<AreaUnit, string> = {
  SquareFeet: 'sq ft',
  SquareMetre: 'm²',
  Perch: 'perches',
  Acre: 'acres',
  Hectare: 'ha'
};

/**
 * The units offered for a building and for land, kept apart deliberately -
 * nobody measures a balcony in hectares, and offering it invites the mistake.
 */
export const BUILDING_UNITS: AreaUnit[] = ['SquareFeet', 'SquareMetre'];
export const LAND_UNITS: AreaUnit[] = ['Perch', 'SquareMetre', 'Acre', 'Hectare'];

export const DEFAULT_BUILDING_UNIT: AreaUnit = 'SquareFeet';

/** Land is bought and sold in perches here; metres are for the paperwork. */
export const DEFAULT_LAND_UNIT: AreaUnit = 'Perch';

/**
 * Which units this person reads areas in, and the arithmetic to honour it.
 *
 * The area of a property is one fact. It was stored as two - squareFeet and
 * squareMeter, each typed into its own box on the form with nothing keeping
 * them in agreement - so a listing could claim 1,200 square feet and 400 square
 * metres at once, and the form asked for the same measurement twice. One figure
 * is captured now, in whichever unit the person prefers, and both columns are
 * derived from it on save so nothing downstream has to change.
 */
@Injectable({ providedIn: 'root' })
export class AreaUnitsService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.userUrl}preferences/`;
  private readonly session = inject(SessionRefreshService);

  private readonly area = signal<AreaUnit>(DEFAULT_BUILDING_UNIT);
  private readonly land = signal<AreaUnit>(DEFAULT_LAND_UNIT);

  /** The unit a building's area is shown and entered in. */
  readonly buildingUnit = this.area.asReadonly();

  /** The unit land is shown and entered in. */
  readonly landUnit = this.land.asReadonly();

  readonly buildingLabel = computed(() => SHORT_LABEL[this.area()]);
  readonly landLabel = computed(() => SHORT_LABEL[this.land()]);

  /**
   * Reads the preference for the signed-in account.
   *
   * A failure leaves the defaults in place rather than surfacing: somebody not
   * signed in has no preference to read, and a form that refuses to draw
   * because a preference lookup 401'd would be a worse answer than square feet.
   */
  load(): Observable<void> {
    // Signed-in-only endpoint. Not asked for a visitor: the answer is always
    // 401, which the browser prints as a red error on every public page, and
    // the result below is exactly what the failure path already returns.
    if (!this.session.looksSignedIn()) {
      return of(undefined);
    }

    return this.http.get<any>(`${this.url}get`).pipe(
      map((response) => response?.responseBody?.content ?? response?.ResponseBody?.Content ?? null),
      tap((content) => {
        if (content?.areaUnit && BUILDING_UNITS.includes(content.areaUnit)) {
          this.area.set(content.areaUnit);
        }

        if (content?.landUnit && LAND_UNITS.includes(content.landUnit)) {
          this.land.set(content.landUnit);
        }
      }),
      map(() => undefined),
      catchError(() => of(undefined))
    );
  }

  /** Saves a choice and applies it immediately. */
  save(areaUnit?: AreaUnit, landUnit?: AreaUnit): Observable<boolean> {
    return this.http
      .post<any>(`${this.url}units`, { AreaUnit: areaUnit ?? null, LandUnit: landUnit ?? null })
      .pipe(
        tap(() => {
          if (areaUnit) {
            this.area.set(areaUnit);
          }

          if (landUnit) {
            this.land.set(landUnit);
          }
        }),
        map(() => true),
        catchError(() => of(false))
      );
  }

  label(unit: AreaUnit): string {
    return SHORT_LABEL[unit] ?? '';
  }

  /** A figure written in `unit`, as square metres. */
  toSquareMetres(value: number | null | undefined, unit: AreaUnit): number | null {
    const amount = Number(value);

    return Number.isFinite(amount) && amount > 0 ? amount * SQUARE_METRES_PER[unit] : null;
  }

  /** Square metres, written in `unit`. */
  fromSquareMetres(squareMetres: number | null | undefined, unit: AreaUnit): number | null {
    const amount = Number(squareMetres);

    return Number.isFinite(amount) && amount > 0 ? amount / SQUARE_METRES_PER[unit] : null;
  }

  /**
   * Rounded for a form field.
   *
   * Two decimals is enough for every unit here and stops a converted value
   * arriving as 111.48387096774194, which reads as a measurement nobody took.
   */
  round(value: number | null | undefined, decimals = 2): number | null {
    if (value === null || value === undefined || !Number.isFinite(Number(value))) {
      return null;
    }

    const factor = Math.pow(10, decimals);

    return Math.round(Number(value) * factor) / factor;
  }

  /** A figure and its unit, for display: "1,200 sq ft". */
  format(squareMetres: number | null | undefined, unit: AreaUnit, decimals = 0): string {
    const value = this.round(this.fromSquareMetres(squareMetres, unit), decimals);

    if (value === null) {
      return '';
    }

    return `${value.toLocaleString(undefined, { maximumFractionDigits: decimals })} ${SHORT_LABEL[unit]}`;
  }
}
