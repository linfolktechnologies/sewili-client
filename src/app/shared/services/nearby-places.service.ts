import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { environment } from '../../../environments/environment';

/**
 * A place as the "search around a place" dropdown offers it.
 *
 * Deliberately smaller than NearbyPlace: a dropdown needs a label and a point,
 * and shipping the rest of the row for twelve suggestions a keystroke is
 * bandwidth spent on fields nothing reads.
 */
export interface PlaceSuggestion {
  id: number;
  placeType: string;
  name: string;
  cityName: string | null;
  district: string | null;
  latitude: number;
  longitude: number;
}

/**
 * A place near a point: what kind it is, what it is called, how far away.
 *
 * `name` is nullable because roughly one row in five of the directory was
 * mapped without a label. The page shows the kind instead - "School, 600 m"
 * is still worth reading when nobody recorded the name.
 */
export interface NearbyPlace {
  id: number;
  placeType: string;
  name: string | null;
  cityName: string | null;
  latitude: number;
  longitude: number;

  /**
   * Null when the place was matched by city rather than by distance - there
   * was no pin to measure from, and zero would read as "on the doorstep".
   */
  distanceKm: number | null;
  matchedByCity?: boolean;
  isConfirmed: boolean;
}

@Injectable({ providedIn: 'root' })
export class NearbyPlacesService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.advertUrl}places/`;

  /**
   * What the directory holds within `radiusKm` of a point.
   *
   * `advertId` is optional and only matters when editing: it comes back with
   * the places this advert already cites marked as confirmed, so re-opening
   * the modal shows the previous answer instead of an empty slate.
   */
  search(
    latitude: number,
    longitude: number,
    radiusKm = 8,
    advertId?: number | null
  ): Observable<NearbyPlace[]> {
    const url = advertId
      ? `${this.baseUrl}nearby?advertId=${advertId}`
      : `${this.baseUrl}nearby`;

    return this.http
      .post<any>(url, { Latitude: latitude, Longitude: longitude, RadiusKm: radiusKm })
      .pipe(
        map(res => (res?.responseBody?.content as NearbyPlace[]) || []),

        // An empty list, not a thrown error. This decorates the advert form;
        // a directory that is briefly unreachable should not stop somebody
        // posting a listing.
        catchError(() => of([] as NearbyPlace[]))
      );
  }

  /**
   * Places whose name matches what has been typed.
   *
   * Answered from Redis on the server, so a repeated prefix costs nothing -
   * which is what makes it safe to call on every keystroke.
   */
  suggest(term: string, limit = 12): Observable<PlaceSuggestion[]> {
    const text = (term || '').trim();

    // Two characters before anything is asked for. One matches a large share
    // of eleven thousand rows and ranks them meaninglessly, which reads as the
    // search being broken rather than as too little having been typed.
    if (text.length < 2) {
      return of([] as PlaceSuggestion[]);
    }

    return this.http
      .get<any>(`${this.baseUrl}suggest?q=${encodeURIComponent(text)}&limit=${limit}`)
      .pipe(
        map(res => (res?.responseBody?.content as PlaceSuggestion[]) || []),
        catchError(() => of([] as PlaceSuggestion[]))
      );
  }

  /** The places an advert cites, for its details page. */
  forAdvert(advertId: number): Observable<NearbyPlace[]> {
    return this.http.get<any>(`${this.baseUrl}advert/${advertId}`).pipe(
      map(res => (res?.responseBody?.content?.places as NearbyPlace[]) || []),
      catchError(() => of([] as NearbyPlace[]))
    );
  }

  /**
   * Replaces what an advert cites.
   *
   * The whole set goes every time - what is absent has been removed. The pin
   * travels with it because the property's stored address often has no
   * coordinates, and without one every distance would save as zero.
   */
  save(
    advertId: number,
    placeIds: number[],
    latitude?: number | null,
    longitude?: number | null
  ): Observable<boolean> {
    return this.http
      .post<any>(`${this.baseUrl}advert/save`, {
        AdvertId: advertId,
        PlaceIds: placeIds,
        Latitude: latitude ?? null,
        Longitude: longitude ?? null
      })
      .pipe(
        map(res => !!res?.responseBody?.isSuccessful),
        catchError(() => of(false))
      );
  }
}

/**
 * The icon for a kind of place, and a readable label for it.
 *
 * Kept beside the service rather than in each component, because the
 * confirmation modal and the details page have to agree: a school that is a
 * graduation cap while it is being confirmed and a generic pin once published
 * reads as two different things.
 *
 * Every value in the PlaceType reference group is listed. An unknown kind -
 * one an administrator added after this shipped - falls back to a map marker
 * rather than to nothing.
 */
const PLACE_VISUALS: Record<string, { icon: string; label: string }> = {
  School:           { icon: 'mdi mdi-school',              label: 'School' },
  University:       { icon: 'mdi mdi-school-outline',      label: 'University' },
  College:          { icon: 'mdi mdi-book-education',      label: 'College' },
  Hospital:         { icon: 'mdi mdi-hospital-building',   label: 'Hospital' },
  Clinic:           { icon: 'mdi mdi-medical-bag',         label: 'Clinic' },
  Pharmacy:         { icon: 'mdi mdi-pill',                label: 'Pharmacy' },
  PoliceStation:    { icon: 'mdi mdi-police-badge',        label: 'Police station' },
  FireStation:      { icon: 'mdi mdi-fire-truck',          label: 'Fire station' },
  Bank:             { icon: 'mdi mdi-bank',                label: 'Bank' },
  PostOffice:       { icon: 'mdi mdi-email-outline',       label: 'Post office' },
  Supermarket:      { icon: 'mdi mdi-cart',                label: 'Supermarket' },
  Market:           { icon: 'mdi mdi-storefront',          label: 'Market' },
  ShoppingMall:     { icon: 'mdi mdi-shopping',            label: 'Shopping mall' },
  Hotel:            { icon: 'mdi mdi-bed',                 label: 'Hotel' },
  GuestHouse:       { icon: 'mdi mdi-home-heart',          label: 'Guest house' },
  Motel:            { icon: 'mdi mdi-bed-outline',         label: 'Motel' },
  Resort:           { icon: 'mdi mdi-palm-tree',           label: 'Resort' },
  Restaurant:       { icon: 'mdi mdi-silverware-fork-knife', label: 'Restaurant' },
  Temple:           { icon: 'mdi mdi-dharmachakra',        label: 'Temple' },
  Church:           { icon: 'mdi mdi-church',              label: 'Church' },
  Mosque:           { icon: 'mdi mdi-mosque',              label: 'Mosque' },
  Kovil:            { icon: 'mdi mdi-om',                  label: 'Kovil' },
  Park:             { icon: 'mdi mdi-tree',                label: 'Park' },
  NationalPark:     { icon: 'mdi mdi-pine-tree',           label: 'National park' },
  NatureReserve:    { icon: 'mdi mdi-leaf',                label: 'Nature reserve' },
  Playground:       { icon: 'mdi mdi-slide',               label: 'Playground' },
  Stadium:          { icon: 'mdi mdi-stadium',             label: 'Stadium' },
  Gym:              { icon: 'mdi mdi-dumbbell',            label: 'Gym' },
  Beach:            { icon: 'mdi mdi-beach',               label: 'Beach' },
  Waterfall:        { icon: 'mdi mdi-waves-arrow-up',      label: 'Waterfall' },
  River:            { icon: 'mdi mdi-waves',               label: 'River' },
  Lake:             { icon: 'mdi mdi-water',               label: 'Lake' },
  Mountain:         { icon: 'mdi mdi-image-filter-hdr',    label: 'Mountain' },
  Viewpoint:        { icon: 'mdi mdi-binoculars',          label: 'Viewpoint' },
  Museum:           { icon: 'mdi mdi-bank-outline',        label: 'Museum' },
  Library:          { icon: 'mdi mdi-library',             label: 'Library' },
  Factory:          { icon: 'mdi mdi-factory',             label: 'Factory' },
  IndustrialZone:   { icon: 'mdi mdi-warehouse',           label: 'Industrial zone' },
  BusStation:       { icon: 'mdi mdi-bus',                 label: 'Bus station' },
  RailwayStation:   { icon: 'mdi mdi-train',               label: 'Railway station' },
  RailwayHalt:      { icon: 'mdi mdi-train-variant',       label: 'Railway halt' },
  Airport:          { icon: 'mdi mdi-airplane',            label: 'Airport' },
  FuelStation:      { icon: 'mdi mdi-gas-station',         label: 'Fuel station' },
  GovernmentOffice: { icon: 'mdi mdi-office-building',     label: 'Government office' },
  Cemetery:         { icon: 'mdi mdi-grave-stone',         label: 'Cemetery' },
  Other:            { icon: 'mdi mdi-map-marker',          label: 'Place' }
};

export function placeIcon(placeType: string): string {
  return PLACE_VISUALS[placeType]?.icon || 'mdi mdi-map-marker';
}

export function placeLabel(placeType: string): string {
  if (PLACE_VISUALS[placeType]) {
    return PLACE_VISUALS[placeType].label;
  }

  // An unrecognised kind is still shown, spaced out from its PascalCase name,
  // so a value added to the reference group later reads as English rather than
  // as "GolfCourse".
  return (placeType || 'Place').replace(/([a-z])([A-Z])/g, '$1 $2');
}

/**
 * A distance a person would say out loud.
 *
 * Under a kilometre is metres, because "0.4 km" is a number nobody uses for a
 * walk to a school. Rounded to fifty metres: the underlying figure is a
 * straight line between two coordinates, and presenting it to the metre would
 * claim a precision the measurement does not have.
 */
export function formatDistance(km: number | null | undefined): string {
  // Nothing at all for a city match. An empty string is what the template
  // hides on; a "0 m" or a dash would both read as a measurement.
  if (km === null || km === undefined || !Number.isFinite(km) || km < 0) {
    return '';
  }

  if (km < 1) {
    return `${Math.max(50, Math.round((km * 1000) / 50) * 50)} m`;
  }

  return `${km.toFixed(1)} km`;
}
