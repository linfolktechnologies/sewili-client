import { CommonModule } from '@angular/common';
import { FormsModule, NgForm } from '@angular/forms';
import { AfterViewInit, ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, NgZone, OnDestroy, OnInit, QueryList, TrackByFunction, ViewChild, ViewChildren, inject } from '@angular/core';
import { NgSelectComponent, NgSelectModule } from '@ng-select/ng-select';
import { FooterComponent } from '../../../shared/widgets/footer/footer.component';
import { RequestModel } from '../../../shared/models/request.model';
import { NavbarFullComponent } from '../../../components/navbar-full/navbar-full.component';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { PropertySearchRequest } from '../../property/extensions/property.search.request';
import { RecommendationService, RecommendedAd } from '../recommendation.service';
import { AdvertService } from '../advert.service';
import { Subject, fromEvent, takeUntil, finalize, of } from 'rxjs';
import { debounceTime, distinctUntilChanged, switchMap, tap, catchError } from 'rxjs/operators';
import { MasterLocationService } from '../../../shared/services/master-location.service';
import { AuthLoginService } from '../../auth/auth.service';
import { UserService } from '../../user-profile/user.service';
import { SeoService } from '../../../shared/services/seo.service';
import { PlaceLinePipe, TranslatePipe } from '../../../shared/i18n/translate.pipe';
import { I18nService } from '../../../shared/i18n/i18n.service';
import { MediaImageDirective } from '../../../shared/directives/media-image.directive';

interface Property {
  id: number;
  image: string;
  name: string;
  sqf: string;
  beds: string;
  baths: string;
  price: string;
}

type ListingMode = 'all' | 'rent' | 'buy' | 'auction';
import {
  NearbyPlacesService, PlaceSuggestion, placeIcon, placeLabel
} from '../../../shared/services/nearby-places.service';
import { advertRoute } from '../../../shared/routing/advert-link';
import { addressLine } from '../../../shared/common/address-line';

interface PropertyTypeOption {
  label: string;
  value: number;
}

interface SavedSearchSnapshot {
  mode: ListingMode;
  filters: Record<string, unknown>;
  savedAt?: string;
}

export interface Filters {
  // Around a place. Optional throughout - a search with no place set sends
  // none of them, and the server treats their absence as "anywhere".
  NearPlaceId?: number;
  NearLatitude?: number;
  NearLongitude?: number;
  NearRadiusKm?: number;

  Province?: string;
  District?: string;

  /**
   * One city. Kept for saved searches written before the multi-select and for
   * anything else that only ever names one; the server prefers Cities when
   * both arrive.
   */
  City?: string;

  /** Several towns at once - what the location panel sends now. */
  Cities?: string[];

  WithinArea?: number;
  Title?: string;

  /** An exact advert code. The Title box also accepts one, by shape. */
  AdvertPublicCode?: string;
  PropertyType?: number;

  /** A category - several types, "any of these". Wins over PropertyType. */
  PropertyTypes?: number[];
  NoOfRooms?: number;
  RoomsNoOrMore?: boolean;
  NoOfStories?: number;
  StoriesNoOrMore?: boolean;
  IsAirConditioned?: boolean;
  IsGarage?: boolean;
  CarSpaces?: number;
  LandAreaMin?: number;
  LandAreaMax?: number;
  NoOfRoomsMin?: number;
  NoOfRoomsMax?: number;
  minPrice?: number;
  maxPrice?: number;
  MinimumValue?: number;
  MaximumValue?: number;
  AdvertType?: number;
  IsAuction?: boolean;
  AvailableBefore?: string;
  HasCoC?: boolean;
  MinRentalDuration?: number;
  bedRooms?: number;
  bathRooms?: number;
  floorLevel?: number;
  hasWater?: boolean;
  hasOnGridElectricity?: boolean;
  hasStorageCage?: boolean;
  hasElevator?: boolean;
  petsAllowed?: boolean;
  heater?: boolean;
  dishwasher?: boolean;
  heatedWater?: boolean;
  solar?: boolean;
  ac?: boolean;

  /** Promoted listings only. Used by the fallback a search with no matches runs. */
  IsFeatured?: boolean;
}

/**
 * The person who listed a property, as the card shows them.
 *
 * Worked out from a dozen possible field spellings, which is why it is built
 * once per result and kept rather than recomputed for every binding that reads
 * a piece of it.
 */
export interface CreatorInfo {
  name: string;

  /**
   * What they are on this listing.
   *
   * The agency's title for somebody who works for one, and "Private Seller"
   * for somebody selling their own place. Not a job description: a buyer is
   * deciding who they are about to talk to, and "who do they answer to" is the
   * useful half of that.
   */
  role: string;

  /** Their profile picture. Empty falls back to initials. */
  image: string;

  /**
   * The header behind the picture: the agency's cover for an employee, the
   * person's own for a private seller. Empty leaves the agency's colour
   * showing, which is the fallback rather than the intent.
   */
  cover: string;

  /** Where the contact button sends mail. Never printed on the card. */
  email: string;

  badge: string;
  initials: string;

  /**
   * Their handle, which is the address of their public page.
   *
   * Empty when the payload did not carry one, and the name is then plain text
   * rather than a link - a profile link built from a guess lands on a "no such
   * profile" page, which is worse than no link at all.
   */
  userName: string;
}

/**
 * One fact in a card's summary panel.
 *
 * Always rendered, even when the answer is not known - a missing row reads as
 * a card that forgot to say, where a dash reads as a listing that did not.
 */
export interface CardFact {
  label: string;
  value: string;

  /** Icon class. A bed reads faster than the word "beds" at this size. */
  icon: string;
}

/**
 * An agency's identity on a card: the colour it picked, its mark, its name.
 *
 * Absent for a private seller - registration gives every seller an Agent row,
 * so having one says nothing on its own.
 */
export interface AgencyBrand {
  has: boolean;
  colour: string;
  logo: string;
  name: string;

  /** The colour is pale enough that white text on it would not be readable. */
  isLight: boolean;
}

@Component({
  selector: 'app-grid',
  standalone: true,
  imports: [CommonModule, NgSelectModule, FooterComponent, RouterLink, NavbarFullComponent, FormsModule, PlaceLinePipe, TranslatePipe, MediaImageDirective],
  templateUrl: './explore-advert.component.html',
  styleUrl: './explore-advert.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AdvertComponent implements OnInit, OnDestroy, AfterViewInit {
  /**
   * The advert's own address, for the template.
   *
   * Exposed as a member because a template can only reach what the class
   * exposes - and it is the shared helper rather than a copy, so this page
   * cannot drift back to linking by row id on its own.
   */
  readonly advertRoute = advertRoute;
  adverts: any[] = [];
  maxPrice: any;
  minPrice: any;
  property: any;

  // ---- search around a place ----
  //
  // A place from the directory plus a radius. The point is what reaches the
  // query - the id travels too, so the server can include listings in the same
  // city that carry no coordinates of their own rather than silently hiding
  // them.

  private readonly nearbyPlaces = inject(NearbyPlacesService);

  readonly placeInput$ = new Subject<string>();
  placeSuggestions: PlaceSuggestion[] = [];
  placeLoading = false;
  selectedPlace: PlaceSuggestion | null = null;
  nearRadiusKm = 5;

  readonly placeIcon = placeIcon;
  readonly placeLabel = placeLabel;

  /** Wires the dropdown to the cached suggest endpoint. */
  private watchPlaceInput(): void {
    this.placeInput$
      .pipe(
        debounceTime(250),
        distinctUntilChanged(),
        switchMap(term => {
          this.placeLoading = true;
          return this.nearbyPlaces.suggest(term, 12);
        }),
        takeUntil(this.destroy$)
      )
      .subscribe(matches => {
        this.placeSuggestions = matches;
        this.placeLoading = false;
        this.cdr.markForCheck();
      });
  }

  onPlaceSelected(place: PlaceSuggestion | null): void {
    this.selectedPlace = place || null;

    if (!place) {
      this.clearPlace();
      return;
    }

    this.filters.NearPlaceId = place.id;
    this.filters.NearLatitude = place.latitude;
    this.filters.NearLongitude = place.longitude;
    this.filters.NearRadiusKm = this.nearRadiusKm;

    this.currentPage = 1;
    this.getAdvertsList();
  }

  clearPlace(): void {
    this.selectedPlace = null;

    // Deleted rather than set to null. The filter object is sent as-is, and a
    // null NearRadiusKm would still be a key the server has to interpret.
    delete (this.filters as any).NearPlaceId;
    delete (this.filters as any).NearLatitude;
    delete (this.filters as any).NearLongitude;
    delete (this.filters as any).NearRadiusKm;

    this.currentPage = 1;
    this.getAdvertsList();
  }


  filters: Filters = {};
  selectedListingMode: ListingMode = 'all';
  readonly rentalPriceMinLimit = 1000;
  readonly rentalPriceMaxLimit = 1000000;
  readonly sellingPriceMinLimit = 100000;
  readonly sellingPriceMaxLimit = 50000000;
  readonly areaRangeMinLimit = 0;
  readonly areaRangeMaxLimit = 50;
  // Both handles start at the ends of the scale, which is what "no price
  // filter" looks like. All mode can return rentals, so the floor is the
  // rental one - see getPriceRangeMinLimit().
  priceRangeMin = this.rentalPriceMinLimit;
  priceRangeMax = this.sellingPriceMaxLimit;
  areaRangeValue = this.areaRangeMinLimit;
  readonly propertyTypeOptions: PropertyTypeOption[] = [
    { label: 'House', value: 1 },
    { label: 'Apartment', value: 2 },
    { label: 'Apartment Unit', value: 3 },
    { label: 'Commercial', value: 4 },
    { label: 'Office Complex', value: 5 },
    { label: 'Land', value: 6 },
    { label: 'Commercial Land', value: 7 },
    { label: 'Villa', value: 8 },
    { label: 'Bungalow', value: 9 },
    { label: 'Room', value: 10 },
    { label: 'Studio Apartment', value: 11 }
  ];
  readonly rentalDurationOptions = [
    { label: '6 months', value: '0.5' },
    { label: '1 year', value: '1' },
    { label: '1.5 years', value: '1.5' },
    { label: '2 years', value: '2' },
    { label: '2+ years', value: 'custom' }
  ];

  // Pagination properties
  currentPage = 1;
  pageSize = 10;
  totalItems = 0;
  totalPages = 0;
  pages: number[] = [];

  // Store pagination flags from API
  paginationFlags: any = {};

  // Performance optimization properties
  private readonly destroy$ = new Subject<void>();
  private readonly imageCache = new Map<string, string>();
  private readonly fallbackImages = Array.from({ length: 12 }, (_, i) => `/assets/images/property/${i + 1}.jpg`);
  private readonly activeSavedSearchStorageKey = 'activeSavedAdvertSearch';
  private readonly savedSearchDraftStorageKey = 'savedAdvertSearchDraft';

  /**
   * What the address bar was last known to say.
   *
   * The page both writes the URL and reads it back, so without this the write
   * would be indistinguishable from somebody pressing back and would set off
   * another search.
   */
  private lastSyncedSearchUrl = '';

  // Loading state
  isLoading = false;
  private readonly favouritePendingIds = new Set<number>();

  // Location states
  provinceList: any[] = [];
  provinceLoading = false;
  provinceInput$ = new Subject<string>();

  districtList: any[] = [];
  districtLoading = false;
  districtInput$ = new Subject<string>();

  cityList: any[] = [];
  cityLoading = false;
  cityInput$ = new Subject<string>();

  sectionCollapsed: Record<'propertyType' | 'location' | 'utilities', boolean> = {
    propertyType: true,
    location: true,
    utilities: true
  };
  saveSearchFeedback = '';
  minRentalDurationOption = '';
  minRentalDurationCustom: number | null = null;

  constructor(
    private seo: SeoService,
    private advertService: AdvertService,
    private recommendations: RecommendationService,
    private authService: AuthLoginService,
    private userService: UserService,
    private masterLocationService: MasterLocationService,
    private i18n: I18nService,
    private route: ActivatedRoute,
    private router: Router,
    private cdr: ChangeDetectorRef
  ) { }

  /**
   * The filter panel, watched so the address bar can keep up with it.
   *
   * Searching is still something the visitor asks for - this does not run one.
   * But the URL is meant to describe what is on screen, and until now it only
   * described the last search that had been submitted: picking three towns and
   * then opening a result lost the towns, because nothing had told the address
   * bar about them.
   */
  @ViewChild('filterForm') private filterForm?: NgForm;

  /** The filter form's own element - it is the panel's scroll container. */
  @ViewChild('filterForm', { read: ElementRef }) private filterFormEl?: ElementRef<HTMLElement>;

  @ViewChildren(NgSelectComponent) private selects?: QueryList<NgSelectComponent>;

  private readonly zone = inject(NgZone);

  ngAfterViewInit(): void {
    this.filterForm?.valueChanges
      ?.pipe(debounceTime(300), takeUntil(this.destroy$))
      .subscribe(() => this.syncSearchToUrl());

    this.closeSelectsOnPanelScroll();
  }

  /**
   * An open dropdown is appended to the body and positioned once, so scrolling
   * the filter panel underneath it would leave it floating over whatever moved
   * into its place. It is closed instead.
   *
   * Bound outside Angular: this fires on every scroll frame, and change
   * detection over a template this size on each one is felt. The zone is
   * re-entered only when there is actually something open to close.
   */
  private closeSelectsOnPanelScroll(): void {
    const el = this.filterFormEl?.nativeElement;
    if (!el) {
      return;
    }

    this.zone.runOutsideAngular(() => {
      fromEvent(el, 'scroll', { passive: true })
        .pipe(takeUntil(this.destroy$))
        .subscribe(() => {
          const open = (this.selects?.toArray() ?? []).filter((s) => s.isOpen);
          if (open.length === 0) {
            return;
          }

          this.zone.run(() => open.forEach((s) => s.close()));
        });
    });
  }

  ngOnInit(): void {
    this.watchPlaceInput();
    this.seo.apply({
      title: 'Property for sale and rent in Sri Lanka | Sewili',
      description: 'Search houses, apartments, land and commercial property across Sri Lanka. '
        + 'Filter by suburb, price, bedrooms and property type.',
      canonicalPath: '/advert/explore'
    });

    this.syncPriceRangeWithListingMode();
    this.applySavedSearchDraft();
    this.syncAreaRangeWithFilters();
    this.setLoadingState(true);

    // The address bar is the search.
    //
    // Every filter lands in the query string, so a search can be copied to
    // somebody else, bookmarked, or returned to with the back button - all
    // three fall out of the same decision, and none of them need the page to
    // remember anything between visits.
    //
    // This subscription is the only place that reads them. It fires on the
    // first load and again on every back and forward, which is exactly the set
    // of moments the form has to be rebuilt from the URL.
    this.route.queryParams
      .pipe(takeUntil(this.destroy$))
      .subscribe(params => {
        // Our own write, coming back round. Re-applying it would be harmless
        // but re-running the search would not: every search would run twice,
        // once for the request and once for the address bar catching up.
        if (this.serializeParams(params) === this.lastSyncedSearchUrl) {
          return;
        }

        this.applySearchFromQueryParams(params);
        this.getAdvertsList();
      });

    this.initLocationStreams();
  }


  private applySavedSearchDraft(): void {
    const draft = this.readSavedSearchSnapshot(this.savedSearchDraftStorageKey);

    if (!draft || typeof draft !== 'object') {
      return;
    }

    const normalized = this.normalizeSavedSearchSnapshot(draft);
    if (!normalized) {
      return;
    }

    this.applyFiltersToForm(normalized.mode, normalized.filters);
    this.persistActiveSavedSearchSelection(normalized);
    localStorage.removeItem(this.savedSearchDraftStorageKey);
  }

  /**
   * Puts a stored filter set back on screen.
   *
   * Shared by the saved-search draft and by a search resumed with the back
   * button: both are the same job - a bag of filters becoming a filled-in form
   * again - and the price sliders, the rental-duration control and the
   * province/district disclosure all have to be brought along or the panel
   * disagrees with the results beside it.
   */
  private applyFiltersToForm(mode: ListingMode, rawFilters: Record<string, unknown>): void {
    this.selectedListingMode = mode;
    this.filters = this.normalizeSavedSearchFilters(rawFilters) as Filters;

    // The pair is shown when it holds something, so a restored search never
    // filters by a province with nothing on screen accounting for it.
    this.searchByProvinceOrDistrict = Boolean(this.filters.Province || this.filters.District);
    if (this.filters.Province) {
      this.loadDistricts(this.filters.Province);
    }

    this.applySavedRentalDurationDraft();
    this.priceRangeMin = Number.isFinite(this.toNullableNumber(this.filters.minPrice) ?? NaN)
      ? this.clampPriceToListingRange(this.toNullableNumber(this.filters.minPrice) ?? this.priceRangeMin)
      : this.priceRangeMin;
    this.priceRangeMax = Number.isFinite(this.toNullableNumber(this.filters.maxPrice) ?? NaN)
      ? this.clampPriceToListingRange(this.toNullableNumber(this.filters.maxPrice) ?? this.priceRangeMax)
      : this.priceRangeMax;
  }

  /**
   * Rebuilds the form from the address bar.
   *
   * Runs before the search on every load, so a pasted link, a bookmark and a
   * press of the back button all arrive at the same place: the filters that
   * address describes, and results that match them.
   *
   * normalizeSavedSearchFilters does the reading. It already accepts a loose
   * bag of strings in either casing, which is exactly what query parameters
   * are, so nothing here has to know the shape of forty filters a second time.
   */
  private applySearchFromQueryParams(params: Record<string, unknown>): void {
    const mode = this.readModeParam(params['mode']);
    const page = Number(params['page']);

    this.applyFiltersToForm(mode, params);

    // Only what the URL actually carried. A bare /advert/explore is a fresh
    // search, and must not inherit the page somebody was on last time.
    this.currentPage = Number.isFinite(page) && page > 0 ? Math.trunc(page) : 1;
    this.applyPlaceFromQueryParams(params);
    this.syncAreaRangeWithFilters();
    this.lastSyncedSearchUrl = this.serializeParams(params);
  }

  /**
   * Puts the "around a place" search back, box and slider included.
   *
   * Rebuilt from the URL rather than looked up again: the four values that run
   * the search are all there, and the name is carried alongside them precisely
   * so this does not have to ask the places service to resolve an id before it
   * can draw anything.
   */
  private applyPlaceFromQueryParams(params: Record<string, unknown>): void {
    const id = Number(params['NearPlaceId']);
    const latitude = Number(params['NearLatitude']);
    const longitude = Number(params['NearLongitude']);

    if (!Number.isFinite(id) || !Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      this.selectedPlace = null;
      return;
    }

    const radius = Number(params['NearRadiusKm']);
    this.nearRadiusKm = Number.isFinite(radius) && radius > 0 ? radius : this.nearRadiusKm;

    this.selectedPlace = {
      id,
      name: this.toOptionalString(params['NearPlaceName']) ?? 'Selected place',
      placeType: '',
      cityName: null,
      district: null,
      latitude,
      longitude
    };

    this.filters.NearPlaceId = id;
    this.filters.NearLatitude = latitude;
    this.filters.NearLongitude = longitude;
    this.filters.NearRadiusKm = this.nearRadiusKm;
  }

  /** Key order is not meaningful in a query string, so it must not be here. */
  private serializeParams(params: Record<string, unknown>): string {
    const normalized: Record<string, string[]> = {};

    for (const key of Object.keys(params).sort()) {
      const value = (params as any)[key];
      if (value === null || value === undefined || value === '') {
        continue;
      }
      normalized[key] = (Array.isArray(value) ? value : [value]).map((v) => String(v));
    }

    return JSON.stringify(normalized);
  }

  /** Validated rather than cast: the value arrives from a URL anyone can edit. */
  private readModeParam(value: unknown): ListingMode {
    const modes: ListingMode[] = ['all', 'rent', 'buy', 'auction'];
    const candidate = String(value ?? '').trim() as ListingMode;

    return modes.includes(candidate) ? candidate : 'all';
  }

  /**
   * The current search, as query parameters.
   *
   * Only what is set: an empty filter is the absence of a parameter rather than
   * an empty one, so an untouched search stays at a bare /advert/explore and a
   * shared link carries nothing the sender did not choose.
   */
  private buildSearchQueryParams(): Record<string, string | string[]> {
    const params: Record<string, string | string[]> = {};
    const filters = this.buildNormalizedSavedSearchFilters();

    for (const [key, value] of Object.entries(filters)) {
      if (value === null || value === undefined || value === '') {
        continue;
      }

      if (Array.isArray(value)) {
        // Repeated keys rather than one comma-joined value: a town with a comma
        // in its name would quietly split into two otherwise.
        const items = value.map((v) => String(v).trim()).filter((v) => v.length > 0);
        if (items.length > 0) {
          params[key] = items;
        }
        continue;
      }

      params[key] = String(value);
    }

    // "Around a place" is added here rather than in
    // buildNormalizedSavedSearchFilters, which is shared with saved searches
    // and deliberately does not carry it. The URL wants more than a saved
    // search does: without these four the panel could show a place and a
    // radius that the address knew nothing about, and a shared link dropped
    // half of what the sender was looking at.
    //
    // The name travels too. The other three are enough to run the search, but
    // not to draw it - restoring from a link would leave the box empty above a
    // radius slider for a place it could not name.
    if (this.selectedPlace) {
      params['NearPlaceId'] = String(this.selectedPlace.id);
      params['NearPlaceName'] = this.selectedPlace.name;
      params['NearLatitude'] = String(this.selectedPlace.latitude);
      params['NearLongitude'] = String(this.selectedPlace.longitude);
      params['NearRadiusKm'] = String(this.nearRadiusKm);
    }

    if (this.selectedListingMode && this.selectedListingMode !== 'all') {
      params['mode'] = this.selectedListingMode;
    }

    if (this.currentPage > 1) {
      params['page'] = String(this.currentPage);
    }

    return params;
  }

  /**
   * Writes the current search into the address bar.
   *
   * replaceUrl, deliberately. Every tweak of a filter is not a place somebody
   * wants to come back to - pushing one history entry per keystroke means
   * leaving the page takes fifteen presses of back. The entry is rewritten in
   * place instead, so back goes where it should: whatever they were looking at
   * before the search.
   *
   * Skipped when the address already says this, which is what keeps the write
   * from feeding the subscription that reads it.
   */
  private syncSearchToUrl(): void {
    const params = this.buildSearchQueryParams();
    const signature = this.serializeParams(params);

    if (signature === this.lastSyncedSearchUrl) {
      return;
    }

    this.lastSyncedSearchUrl = signature;

    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: params,
      replaceUrl: true
    });
  }

  initLocationStreams(): void {
    this.provinceInput$
      .pipe(
        takeUntil(this.destroy$),
        debounceTime(300),
        tap(() => { this.provinceLoading = true; this.cdr.markForCheck(); }),
        switchMap((term: string) => this.masterLocationService.getProvinces(term)),
        tap(() => { this.provinceLoading = false; this.cdr.markForCheck(); }),
        catchError(() => {
          this.provinceLoading = false;
          this.cdr.markForCheck();
          return of([]);
        })
      )
      .subscribe((provinces: any[]) => {
        this.provinceList = provinces;
        this.cdr.markForCheck();
      });

    this.districtInput$
      .pipe(
        takeUntil(this.destroy$),
        debounceTime(300),
        tap(() => { this.districtLoading = true; this.cdr.markForCheck(); }),
        switchMap((term: string) => this.masterLocationService.searchDistricts(this.filters.Province || '', term)),
        tap(() => { this.districtLoading = false; this.cdr.markForCheck(); }),
        catchError(() => {
          this.districtLoading = false;
          this.cdr.markForCheck();
          return of([]);
        })
      )
      .subscribe((districts: any[]) => {
        this.districtList = districts;
        this.cdr.markForCheck();
      });

    this.cityInput$
      .pipe(
        takeUntil(this.destroy$),
        debounceTime(300),
        tap(() => { this.cityLoading = true; this.cdr.markForCheck(); }),
        // By name alone. The multi-select sits above the province/district
        // pair and works whether or not they are showing, so scoping the
        // lookup to them would leave it answering nothing in the ordinary case.
        // ng-select pushes null through the typeahead when it wipes the search
        // box after a pick, so the term is normalised before it is sent.
        switchMap((term: string | null) => this.masterLocationService.searchCitiesByName(term ?? '')),
        tap(() => { this.cityLoading = false; this.cdr.markForCheck(); }),
        catchError(() => {
          this.cityLoading = false;
          this.cdr.markForCheck();
          return of([]);
        })
      )
      .subscribe((cities: any[]) => {
        this.cityList = cities;
        this.cdr.markForCheck();
      });
  }

  // Location Handlers
  onProvinceChange(): void {
    // The chosen cities are deliberately left alone. They are no longer a
    // child of this dropdown - somebody may be comparing towns across two
    // provinces - so changing the province must not silently empty them.
    this.filters.District = undefined;
    this.districtList = [];
    if (this.filters.Province) {
      this.loadDistricts(this.filters.Province);
    }
  }

  onDistrictChange(): void {
    // Nothing to clear: cities stand on their own now.
  }

  /**
   * Whether the province and district dropdowns are showing.
   *
   * Off by default. Most people search by town, and the two dropdowns above
   * the thing they actually want made them scroll past a cascade they had no
   * use for.
   */
  searchByProvinceOrDistrict = false;

  onSearchByProvinceOrDistrictChange(): void {
    if (!this.searchByProvinceOrDistrict) {
      // Hidden means not applied. Leaving the values set would go on narrowing
      // every search with nothing on screen to say why.
      this.filters.Province = undefined;
      this.filters.District = undefined;
      this.districtList = [];
    }

    this.cdr.markForCheck();
  }

  /** The cities shown as chips, with the overflow counted rather than listed. */
  get visibleCityChips(): string[] {
    return (this.filters.Cities ?? []).slice(0, this.maxVisibleCityChips);
  }

  get hiddenCityChipCount(): number {
    return Math.max(0, (this.filters.Cities ?? []).length - this.maxVisibleCityChips);
  }

  /** How many chips fit before the row would wrap past the field. */
  readonly maxVisibleCityChips = 3;

  removeCity(city: string): void {
    this.filters.Cities = (this.filters.Cities ?? []).filter((c) => c !== city);
    this.cdr.markForCheck();
  }

  clearCities(): void {
    this.filters.Cities = [];
    this.cdr.markForCheck();
  }

  loadDistricts(provinceName: string): void {
    this.districtLoading = true;
    this.masterLocationService.searchDistricts(provinceName, '').subscribe(districts => {
      this.districtList = districts;
      this.districtLoading = false;
      this.cdr.markForCheck();
    });
  }

  onProvinceSearch(event: any): void {
    const term = event.term || '';
    this.provinceInput$.next(term);
  }

  onProvinceFocus(): void {
    this.provinceInput$.next('');
  }

  onDistrictSearch(event: any): void {
    const term = event.term || '';
    this.districtInput$.next(term);
  }

  onCitySearch(event: any): void {
    const term = event.term || '';
    this.cityInput$.next(term);
  }

  onCityFocus(): void {
    // Opens with something in it. An autocomplete that is blank until the
    // first keystroke reads as broken to somebody who does not yet know which
    // towns exist.
    this.cityInput$.next('');
  }

  getAdvertsList(search?: PropertySearchRequest): void {
    this.setLoadingState(true);

    this.applyListingModeToFilters();

    // The slider moves independently of the dropdown, so the radius is
    // refreshed here rather than only when a place is picked.
    if (this.selectedPlace) {
      this.filters.NearRadiusKm = this.nearRadiusKm;
    }

    const searchQuery: RequestModel = {
      Filters: this.buildOutgoingFilters(),
      Paging: {
        PageNo: this.currentPage,
        PageSize: this.pageSize
      },
      Sorting: [
        {
          ColumnName: "price",
          SortOrder: "asc"
        }
      ]
    };

    // The address bar follows the search, on every route into it - the filter
    // panel, the mode tabs, the pager. Whatever leaves the page next, the URL
    // behind it already describes what was on screen.
    this.syncSearchToUrl();

    // What somebody types into the filters says more about what they want
    // than anything they click afterwards.
    this.recommendations.record({
      action: 'search',
      suburb: this.filters?.Cities?.[0] || this.filters?.City || null,
      district: this.filters?.District || null,
      propertyType: this.propertyTypeName(this.filters?.PropertyType),
      bedrooms: this.toNullableNumber(this.filters?.bedRooms),
      listingType: this.selectedListingMode === 'rent' ? 'Rent' : 'Sale'
    });

    this.advertService.getAdverts(searchQuery)
      .pipe(
        takeUntil(this.destroy$),
        finalize(() => this.setLoadingState(false))
      )
      .subscribe({
        next: (data) => this.handleApiResponse(data),
        error: (err) => this.handleApiError(err)
      });
  }

  /**
   * What actually goes to the server.
   *
   * The panel's own state is not the request: province and district are only
   * part of the search while the checkbox is showing them, and an empty city
   * list is the absence of a filter rather than a filter matching nothing.
   * Sending either of those verbatim narrows results with nothing on screen to
   * explain it.
   */
  private buildOutgoingFilters(): Filters {
    const outgoing: Filters = { ...this.filters };

    const cities = (outgoing.Cities ?? [])
      .map((c) => String(c ?? '').trim())
      .filter((c) => c.length > 0);

    if (cities.length > 0) {
      outgoing.Cities = cities;

      // The first town also goes as the old single City, purely so this still
      // narrows against a backend that predates the Cities filter - there, an
      // unknown field is dropped and the search would otherwise come back
      // unfiltered. The current backend prefers Cities and ignores this.
      // Remove once nothing serving Cities-unaware responses is left.
      outgoing.City = cities[0];
    } else {
      delete outgoing.Cities;
    }

    if (!this.searchByProvinceOrDistrict) {
      delete outgoing.Province;
      delete outgoing.District;
    }

    // One or the other. The server prefers the list anyway; sending only it
    // keeps the request saying what the panel shows.
    if (outgoing.PropertyTypes?.length) {
      delete outgoing.PropertyType;
    } else {
      delete outgoing.PropertyTypes;
    }

    return outgoing;
  }

  setListingMode(mode: ListingMode): void {
    if (this.selectedListingMode === mode) {
      return;
    }

    this.selectedListingMode = mode;
    this.resetModeSpecificFilters(mode);
    this.ensurePropertyTypeIsAllowedForMode();
    this.syncPriceRangeWithListingMode();
    this.currentPage = 1;
    this.getAdvertsList();
  }

  showRentFields(): boolean {
    return this.selectedListingMode === 'rent';
  }

  showSellFields(): boolean {
    return this.selectedListingMode === 'buy';
  }

  toggleSection(section: 'propertyType' | 'location' | 'utilities'): void {
    this.sectionCollapsed[section] = !this.sectionCollapsed[section];
  }

  isSectionCollapsed(section: 'propertyType' | 'location' | 'utilities'): boolean {
    return this.sectionCollapsed[section];
  }

  private resetModeSpecificFilters(mode: ListingMode): void {
    if (mode !== 'rent') {
      delete this.filters.AvailableBefore;
      delete (this.filters as any).availableBefore;
      this.minRentalDurationOption = '';
      this.minRentalDurationCustom = null;
      delete this.filters.MinRentalDuration;
      delete (this.filters as any).minRentalDuration;
    }

    if (mode !== 'buy') {
      delete this.filters.HasCoC;
      delete (this.filters as any).hasCoC;
    }
  }

  isRentalOnlyMode(): boolean {
    return this.selectedListingMode === 'rent';
  }

  shouldShowMaxPriceFilter(): boolean {
    return !this.isRentalOnlyMode();
  }

  getFilteredPropertyTypeOptions(): PropertyTypeOption[] {
    if (this.isRentalOnlyMode()) {
      return this.propertyTypeOptions.filter(type => type.value !== 6 && type.value !== 7);
    }

    return this.propertyTypeOptions;
  }

  private ensurePropertyTypeIsAllowedForMode(): void {
    if (this.filters.PropertyTypes?.length) {
      const allowedTypes = this.getFilteredPropertyTypeOptions().map((item) => item.value);
      this.filters.PropertyTypes = this.filters.PropertyTypes.filter((t) => allowedTypes.includes(t));

      if (!this.filters.PropertyTypes.length) {
        delete this.filters.PropertyTypes;
      }
    }

    const selected = Number(this.filters.PropertyType || 0);
    if (selected <= 0) {
      return;
    }

    const allowed = this.getFilteredPropertyTypeOptions().some(item => item.value === selected);
    if (!allowed) {
      delete this.filters.PropertyType;
    }
  }

  onMinRentalDurationOptionChange(value: string): void {
    this.minRentalDurationOption = value;

    if (!value) {
      this.minRentalDurationCustom = null;
      delete this.filters.MinRentalDuration;
      delete (this.filters as any).minRentalDuration;
      return;
    }

    if (value === 'custom') {
      const custom = Number(this.minRentalDurationCustom);
      if (Number.isFinite(custom) && custom >= 2) {
        this.filters.MinRentalDuration = custom;
        (this.filters as any).minRentalDuration = custom;
      } else {
        delete this.filters.MinRentalDuration;
        delete (this.filters as any).minRentalDuration;
      }
      return;
    }

    const normalized = Number(value);
    this.minRentalDurationCustom = null;
    if (Number.isFinite(normalized)) {
      this.filters.MinRentalDuration = normalized;
      (this.filters as any).minRentalDuration = normalized;
    }
  }

  onMinRentalDurationCustomInput(): void {
    if (this.minRentalDurationOption !== 'custom') {
      return;
    }

    const custom = Number(this.minRentalDurationCustom);
    if (Number.isFinite(custom) && custom >= 2) {
      this.filters.MinRentalDuration = custom;
      (this.filters as any).minRentalDuration = custom;
      return;
    }

    delete this.filters.MinRentalDuration;
    delete (this.filters as any).minRentalDuration;
  }

  getSelectedPropertyType(): number {
    return Number(this.filters.PropertyType || 0);
  }

  private isLandPropertyType(value: number): boolean {
    return value === 6 || value === 7;
  }

  showBedBathRoomsFilter(): boolean {
    return [1, 2, 3, 8, 9, 10, 11].includes(this.getSelectedPropertyType());
  }

  showNoOfStoriesFilter(): boolean {
    return [1, 2, 3, 4, 5, 8, 9].includes(this.getSelectedPropertyType());
  }

  showFloorLevelFilter(): boolean {
    return [2, 3, 5, 11].includes(this.getSelectedPropertyType());
  }

  showHasGarageFilter(): boolean {
    const pt = this.getSelectedPropertyType();
    return pt === 0 || [1, 4, 8, 9].includes(pt);
  }

  showHasStorageCageFilter(): boolean {
    const pt = this.getSelectedPropertyType();
    return pt === 0 || [2, 3, 4, 5, 11].includes(pt);
  }

  showAmenitiesFilter(): boolean {
    const pt = this.getSelectedPropertyType();
    return pt === 0 || (pt > 0 && !this.isLandPropertyType(pt));
  }

  showResidentialAmenitiesFilter(): boolean {
    const pt = this.getSelectedPropertyType();
    return pt === 0 || [1, 2, 3, 8, 9, 10, 11].includes(pt);
  }

  showUtilityFieldsFilter(): boolean {
    const pt = this.getSelectedPropertyType();
    return pt === 0 || [1, 6, 7, 8, 9].includes(pt);
  }

  showHasCoCFilter(): boolean {
    const pt = this.getSelectedPropertyType();
    if (!this.showSellFields()) {
      return false;
    }

    return pt === 0 || (pt > 0 && !this.isLandPropertyType(pt));
  }

  get availableBeforeMinDateTime(): string {
    return this.toDateTimeLocal(new Date());
  }

  private toDateTimeLocal(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    const hour = String(date.getHours()).padStart(2, '0');
    const minute = String(date.getMinutes()).padStart(2, '0');
    return `${year}-${month}-${day}T${hour}:${minute}`;
  }

  onPriceMinInput(value: number): void {
    if (this.isRentalOnlyMode()) {
      this.onRentBudgetInput(value);
      return;
    }

    const normalized = this.clampPriceToListingRange(value);
    this.priceRangeMin = Math.min(normalized, this.priceRangeMax);
    this.updatePriceFilters();
  }

  /**
   * Rent mode's single handle: a budget - "up to this much a month".
   *
   * It used to set the minimum and the maximum to the same value, so dragging
   * it to 480,000 searched for rents of exactly 480,000. Every cheaper rental
   * was excluded and the page said nothing matched, while the slider read as
   * if it were a ceiling. A renter sets what they can afford; anything under
   * it is wanted, so the floor stays open.
   */
  onRentBudgetInput(value: number): void {
    this.priceRangeMin = this.getPriceRangeMinLimit();
    this.priceRangeMax = this.clampPriceToListingRange(value);
    this.updatePriceFilters();
  }

  /** What the rent budget reads as: "Up to 480,000 LKR", or "Any rent" at the top of the scale. */
  getRentBudgetDisplay(): string {
    return this.isPriceMaxUnbounded()
      ? this.i18n.t('advert.anyRent')
      : this.i18n.t('advert.rentUpTo', { amount: this.formatLkr(this.priceRangeMax) });
  }

  onPriceMaxInput(value: number): void {
    const normalized = this.clampPriceToListingRange(value);
    this.priceRangeMax = Math.max(normalized, this.priceRangeMin);
    this.updatePriceFilters();
  }

  onAreaRangeInput(value: number): void {
    const normalized = this.clampAreaRangeToLimit(value);
    this.areaRangeValue = normalized;

    if (normalized > 0) {
      this.filters.WithinArea = normalized;
    } else {
      delete this.filters.WithinArea;
    }
  }

  getAreaRangeDisplay(): string {
    return `${this.areaRangeValue} KM`;
  }

  getAreaRangePercent(): number {
    const span = this.areaRangeMaxLimit - this.areaRangeMinLimit;
    if (span <= 0) {
      return 0;
    }

    return Math.max(0, Math.min(100, (this.areaRangeValue / span) * 100));
  }

  /**
   * The bottom of the slider's scale.
   *
   * Only a sale-only search starts at the selling floor. All and Auction both
   * return rentals - a rental auction is an auction - and a scale that starts
   * at 100,000 cannot express a rent, which is most rents in this market.
   */
  getPriceRangeMinLimit(): number {
    return this.selectedListingMode === 'buy'
      ? this.sellingPriceMinLimit
      : this.rentalPriceMinLimit;
  }

  /**
   * The top of the scale. Rent-only stops at the rental ceiling; every other
   * mode can return a sale, so it has to reach the selling one.
   */
  getPriceRangeMaxLimit(): number {
    return this.isRentalListingMode()
      ? this.rentalPriceMaxLimit
      : this.sellingPriceMaxLimit;
  }

  getPriceRangeHeading(): string {
    // Built here rather than in the template because it depends on the listing
    // mode, so it has to go through the dictionary by hand - a template pipe
    // cannot reach a string assembled in code.
    // "Selling Price Range" over a scale that also covers rents was part of
    // what made the filter confusing: it read as a control for sales, so
    // nobody expected it to be quietly excluding rentals.
    if (this.isRentalListingMode()) {
      return this.i18n.t('advert.rentPriceRange');
    }

    return this.selectedListingMode === 'buy'
      ? this.i18n.t('advert.sellingPriceRange')
      : this.i18n.t('advert.priceRange');
  }

  getPriceRangeMaxDisplay(): string {
    // At the far edge the slider stops being an upper bound and becomes
    // "and above", so the label has to say so rather than implying a cap.
    if (this.isPriceMaxUnbounded()) {
      return this.formatLkr(this.getPriceRangeMaxLimit()) + '+';
    }

    return this.formatLkr(this.priceRangeMax);
  }

  /**
   * True when the max handle sits at the top of the track. The search then has
   * no upper limit, so a property above the slider's ceiling is still found
   * instead of being silently excluded.
   */
  isPriceMaxUnbounded(): boolean {
    return this.priceRangeMax >= this.getPriceRangeMaxLimit();
  }

  getPriceRangeSelectionPercent(): number {
    const min = this.getPriceRangeMinLimit();
    const max = this.getPriceRangeMaxLimit();
    const span = max - min;
    if (span <= 0) {
      return 100;
    }

    const selectedSpan = this.priceRangeMax - this.priceRangeMin;
    return Math.max(0, Math.min(100, (selectedSpan / span) * 100));
  }

  getPriceRangeMinPercent(): number {
    const min = this.getPriceRangeMinLimit();
    const max = this.getPriceRangeMaxLimit();
    const span = max - min;
    if (span <= 0) {
      return 0;
    }

    return Math.max(0, Math.min(100, ((this.priceRangeMin - min) / span) * 100));
  }

  getPriceRangeMaxPercent(): number {
    const min = this.getPriceRangeMinLimit();
    const max = this.getPriceRangeMaxLimit();
    const span = max - min;
    if (span <= 0) {
      return 100;
    }

    return Math.max(0, Math.min(100, ((this.priceRangeMax - min) / span) * 100));
  }

  formatLkr(value: number): string {
    const safeValue = Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
    return safeValue.toLocaleString('en-LK') + ' LKR';
  }

  isListingMode(mode: ListingMode): boolean {
    return this.selectedListingMode === mode;
  }

  private applyListingModeToFilters(): void {
    if (this.isRentalOnlyMode()) {
      this.priceRangeMin = this.getPriceRangeMinLimit();
      delete this.filters.minPrice;
      delete this.filters.MinimumValue;
    }

    delete this.filters.AdvertType;
    delete this.filters.IsAuction;
    delete (this.filters as any).availableBefore;
    delete (this.filters as any).hasCoC;
    delete (this.filters as any).minRentalDuration;

    // An unticked box means "I do not mind", not "must not have one".
    //
    // These were coerced to a boolean and sent on every search, and the API
    // reads a boolean that is present as a requirement - so isAirConditioned:
    // false went out with every query and quietly excluded every air
    // conditioned property from every result, including one searched for by
    // its own title.
    this.applyAmenityFlag('IsAirConditioned', 'isAirConditioned');
    this.applyAmenityFlag('IsGarage', 'isGarage');

    if (this.filters.bedRooms !== undefined) {
      (this.filters as any).BedRooms = this.filters.bedRooms;
    }

    if (this.filters.bathRooms !== undefined) {
      (this.filters as any).BathRooms = this.filters.bathRooms;
    }

    if (this.filters.floorLevel !== undefined) {
      (this.filters as any).FloorLevel = this.filters.floorLevel;
    }

    if (this.filters.hasWater !== undefined) {
      (this.filters as any).HasWater = this.filters.hasWater;
    }

    if (this.filters.hasOnGridElectricity !== undefined) {
      (this.filters as any).HasOnGridElectricity = this.filters.hasOnGridElectricity;
    }

    if (this.filters.hasStorageCage !== undefined) {
      (this.filters as any).HasStorageCage = this.filters.hasStorageCage;
    }

    if (this.filters.hasElevator !== undefined) {
      (this.filters as any).HasElevator = this.filters.hasElevator;
    }

    if (this.filters.petsAllowed !== undefined) {
      (this.filters as any).PetsAllowed = this.filters.petsAllowed;
    }

    if (this.filters.heater !== undefined) {
      (this.filters as any).Heater = this.filters.heater;
    }

    if (this.filters.dishwasher !== undefined) {
      (this.filters as any).Dishwasher = this.filters.dishwasher;
    }

    if (this.filters.heatedWater !== undefined) {
      (this.filters as any).HeatedWater = this.filters.heatedWater;
    }

    if (this.filters.solar !== undefined) {
      (this.filters as any).Solar = this.filters.solar;
    }

    if (this.filters.ac !== undefined) {
      (this.filters as any).Ac = this.filters.ac;
    }

    if (this.selectedListingMode === 'rent') {
      this.filters.AdvertType = 1;
      this.filters.IsAuction = false;

      const availableBefore = String(this.filters.AvailableBefore || '').trim();
      if (availableBefore) {
        this.filters.AvailableBefore = availableBefore;
        (this.filters as any).availableBefore = availableBefore;
      } else {
        delete this.filters.AvailableBefore;
      }

      delete this.filters.HasCoC;

      if (this.filters.MinRentalDuration !== undefined && this.filters.MinRentalDuration !== null) {
        (this.filters as any).minRentalDuration = this.filters.MinRentalDuration;
        (this.filters as any).MinRentalDuration = this.filters.MinRentalDuration;
      } else {
        delete this.filters.MinRentalDuration;
        delete (this.filters as any).minRentalDuration;
        delete (this.filters as any).MinRentalDuration;
      }
      return;
    }

    if (this.selectedListingMode === 'buy') {
      this.filters.AdvertType = 3;
      this.filters.IsAuction = false;

      const hasCoC = this.toBoolean(this.filters.HasCoC ?? (this.filters as any).hasCoC);
      this.filters.HasCoC = hasCoC;
      (this.filters as any).hasCoC = hasCoC;

      delete this.filters.AvailableBefore;
      delete this.filters.MinRentalDuration;
      delete (this.filters as any).minRentalDuration;
      delete (this.filters as any).MinRentalDuration;
      return;
    }

    if (this.selectedListingMode === 'auction') {
      this.filters.IsAuction = true;
    }

    delete this.filters.AvailableBefore;
    delete this.filters.HasCoC;
    delete this.filters.MinRentalDuration;
    delete (this.filters as any).minRentalDuration;
    delete (this.filters as any).MinRentalDuration;
  }

  applyFilters(): void {
    this.updatePriceFilters();
    this.currentPage = 1;
    this.getAdvertsList();
  }

  /**
   * Whether anything is currently narrowing the results.
   *
   * Drives whether the clear button is offered at all: a button that undoes
   * nothing is furniture, and on a panel this long it is one more thing to read
   * past. Asked of the panel's own state rather than of the query string,
   * because the builder always writes a price - the slider has to sit
   * somewhere - so a URL is never empty even when the search is.
   */
  hasActiveFilters(): boolean {
    const f = this.filters;

    if ((f.Cities?.length ?? 0) > 0 || f.City || f.Province || f.District) {
      return true;
    }

    if (this.selectedPlace || this.areaRangeValue > this.areaRangeMinLimit) {
      return true;
    }

    if (this.toOptionalString(f.Title) || this.toOptionalString(f.AdvertPublicCode)) {
      return true;
    }

    // The sliders count only once moved off their ends. Sitting at the full
    // span is the absence of a price filter, not a price filter that happens
    // to admit everything.
    if (this.priceRangeMin > this.getPriceRangeMinLimit() || !this.isPriceMaxUnbounded()) {
      return true;
    }

    const numbers = [
      f.PropertyType, f.bedRooms, f.bathRooms, f.NoOfRooms, f.NoOfRoomsMin, f.NoOfRoomsMax,
      f.NoOfStories, f.floorLevel, f.CarSpaces, f.MinRentalDuration, f.LandAreaMin, f.LandAreaMax
    ];

    const flags = [
      f.IsAirConditioned, f.IsGarage, f.HasCoC, f.hasWater, f.hasOnGridElectricity,
      f.hasStorageCage, f.hasElevator, f.petsAllowed, f.heater, f.dishwasher,
      f.heatedWater, f.solar, f.ac, f.RoomsNoOrMore, f.StoriesNoOrMore
    ];

    return numbers.some((value) => value !== undefined && value !== null)
      || flags.some((value) => value !== undefined && value !== null)
      || Boolean(this.toOptionalString(f.AvailableBefore));
  }

  /**
   * Empties the panel and searches again.
   *
   * The listing mode is deliberately left alone. It is the tab somebody chose -
   * they are still browsing rentals, just without narrowing - and throwing them
   * back to All would be answering a question they did not ask.
   *
   * Everything else goes, the address bar included: getAdvertsList writes the
   * URL, so a cleared panel leaves a clean /advert/explore behind it rather
   * than a link that still describes the search that was just discarded.
   */
  clearAllFilters(): void {
    this.filters = {};
    this.searchByProvinceOrDistrict = false;
    this.districtList = [];

    this.clearPlace();
    this.nearRadiusKm = 5;

    this.areaRangeValue = this.areaRangeMinLimit;
    this.syncPriceRangeWithListingMode();

    // Re-applied after the reset: the mode implies an advert type, and clearing
    // the bag above threw that away along with everything else.
    this.applyListingModeToFilters();

    this.currentPage = 1;
    this.getAdvertsList();
    this.cdr.markForCheck();
  }

  isUserLoggedIn(): boolean {
    return this.authService.loggedIn();
  }

  onSaveSearch(): void {
    if (!this.isUserLoggedIn()) {
      return;
    }

    if (this.isSaveSearchDisabled()) {
      return;
    }

    const payload = this.buildSavedSearchSnapshot(true);

    const identity = this.getSavedSearchIdentity();

    this.userService.addUserSavedSearch({
      Name: identity.name,
      Email: identity.email,
      SavedSearch: JSON.stringify(payload)
    })
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: () => {
          this.cacheSavedSearchLocally(payload);
          this.persistActiveSavedSearchSelection(payload);
          this.saveSearchFeedback = 'Search saved successfully.';
          this.cdr.markForCheck();
        },
        error: () => {
          this.saveSearchFeedback = 'Unable to save search right now.';
          this.cdr.markForCheck();
        }
      });
  }

  private cacheSavedSearchLocally(payload: SavedSearchSnapshot): void {
    const key = 'savedAdvertSearches';

    try {
      const raw = localStorage.getItem(key);
      const parsed = JSON.parse(String(raw || '[]'));
      const existing = Array.isArray(parsed) ? parsed : [];
      const next = [payload, ...existing].slice(0, 20);
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      // Ignore local cache errors after the API save succeeds.
    }
  }

  isSaveSearchDisabled(): boolean {
    if (!this.isUserLoggedIn()) {
      return true;
    }

    const persisted = this.getPersistedSavedSearchSignature();
    if (!persisted) {
      return false;
    }

    return this.getCurrentSavedSearchSignature() === persisted;
  }

  private buildSavedSearchSnapshot(includeSavedAt: boolean): SavedSearchSnapshot {
    const filters = this.buildNormalizedSavedSearchFilters();
    const snapshot: SavedSearchSnapshot = {
      mode: this.selectedListingMode,
      filters
    };

    if (includeSavedAt) {
      snapshot.savedAt = new Date().toISOString();
    }

    return snapshot;
  }

  private buildNormalizedSavedSearchFilters(): Record<string, unknown> {
    const filters: Record<string, unknown> = {};

    this.copyStringFilter(filters, 'Province', this.filters.Province);
    this.copyStringFilter(filters, 'District', this.filters.District);
    this.copyStringFilter(filters, 'City', this.filters.City);

    const savedCities = (this.filters.Cities ?? [])
      .map((c) => String(c ?? '').trim())
      .filter((c) => c.length > 0);

    if (savedCities.length > 0) {
      filters['Cities'] = savedCities;
    }
    this.copyNumberFilter(filters, 'WithinArea', this.filters.WithinArea);
    this.copyStringFilter(filters, 'Title', this.filters.Title);
    this.copyNumberFilter(filters, 'PropertyType', this.filters.PropertyType);

    if (this.filters.PropertyTypes?.length) {
      filters['PropertyTypes'] = [...this.filters.PropertyTypes];
    }
    this.copyNumberFilter(filters, 'NoOfRooms', this.filters.NoOfRooms);
    this.copyBooleanFilter(filters, 'RoomsNoOrMore', this.filters.RoomsNoOrMore);
    this.copyNumberFilter(filters, 'NoOfStories', this.filters.NoOfStories);
    this.copyBooleanFilter(filters, 'StoriesNoOrMore', this.filters.StoriesNoOrMore);
    this.copyBooleanFilter(filters, 'IsAirConditioned', this.filters.IsAirConditioned);
    this.copyBooleanFilter(filters, 'IsGarage', this.filters.IsGarage);
    this.copyNumberFilter(filters, 'CarSpaces', this.filters.CarSpaces);
    this.copyNumberFilter(filters, 'LandAreaMin', this.filters.LandAreaMin);
    this.copyNumberFilter(filters, 'LandAreaMax', this.filters.LandAreaMax);
    this.copyNumberFilter(filters, 'NoOfRoomsMin', this.filters.NoOfRoomsMin);
    this.copyNumberFilter(filters, 'NoOfRoomsMax', this.filters.NoOfRoomsMax);
    this.copyNumberFilter(filters, 'minPrice', this.filters.minPrice);
    this.copyNumberFilter(filters, 'maxPrice', this.filters.maxPrice);
    this.copyNumberFilter(filters, 'MinimumValue', this.filters.MinimumValue);
    this.copyNumberFilter(filters, 'MaximumValue', this.filters.MaximumValue);
    this.copyNumberFilter(filters, 'AdvertType', this.filters.AdvertType);
    this.copyBooleanFilter(filters, 'IsAuction', this.filters.IsAuction);
    this.copyStringFilter(filters, 'AvailableBefore', this.filters.AvailableBefore);
    this.copyBooleanFilter(filters, 'HasCoC', this.filters.HasCoC);
    this.copyNumberFilter(filters, 'MinRentalDuration', this.filters.MinRentalDuration);
    this.copyNumberFilter(filters, 'bedRooms', this.filters.bedRooms);
    this.copyNumberFilter(filters, 'bathRooms', this.filters.bathRooms);
    this.copyNumberFilter(filters, 'floorLevel', this.filters.floorLevel);
    this.copyBooleanFilter(filters, 'hasWater', this.filters.hasWater);
    this.copyBooleanFilter(filters, 'hasOnGridElectricity', this.filters.hasOnGridElectricity);
    this.copyBooleanFilter(filters, 'hasStorageCage', this.filters.hasStorageCage);
    this.copyBooleanFilter(filters, 'hasElevator', this.filters.hasElevator);
    this.copyBooleanFilter(filters, 'petsAllowed', this.filters.petsAllowed);
    this.copyBooleanFilter(filters, 'heater', this.filters.heater);
    this.copyBooleanFilter(filters, 'dishwasher', this.filters.dishwasher);
    this.copyBooleanFilter(filters, 'heatedWater', this.filters.heatedWater);
    this.copyBooleanFilter(filters, 'solar', this.filters.solar);
    this.copyBooleanFilter(filters, 'ac', this.filters.ac);

    filters['minPrice'] = this.priceRangeMin;
    filters['MinimumValue'] = this.priceRangeMin;

    // Handle at the top of the track means "no maximum". Sending the ceiling
    // would hide everything priced above it.
    if (this.isPriceMaxUnbounded()) {
      delete filters['maxPrice'];
      delete filters['MaximumValue'];
    } else {
      filters['maxPrice'] = this.priceRangeMax;
      filters['MaximumValue'] = this.priceRangeMax;
    }

    if (this.areaRangeValue > 0) {
      filters['WithinArea'] = this.areaRangeValue;
    } else {
      delete filters['WithinArea'];
    }

    if (this.selectedListingMode === 'rent') {
      filters['AdvertType'] = 1;
      filters['IsAuction'] = false;

      const availableBefore = this.toOptionalString(this.filters.AvailableBefore);
      if (availableBefore) {
        filters['AvailableBefore'] = availableBefore;
      } else {
        delete filters['AvailableBefore'];
      }

      const rentalDuration = this.getRentalDurationSelectionValue();
      if (rentalDuration !== null) {
        filters['MinRentalDuration'] = rentalDuration;
      } else {
        delete filters['MinRentalDuration'];
      }
    } else if (this.selectedListingMode === 'buy') {
      filters['AdvertType'] = 3;
      filters['IsAuction'] = false;

      const hasCoC = this.toBoolean(this.filters.HasCoC ?? (this.filters as any).hasCoC);
      filters['HasCoC'] = hasCoC;
      (filters as any).hasCoC = hasCoC;
    } else if (this.selectedListingMode === 'auction') {
      filters['IsAuction'] = true;
      delete filters['AvailableBefore'];
      delete filters['HasCoC'];
      delete filters['MinRentalDuration'];
    } else {
      delete filters['AdvertType'];
      delete filters['IsAuction'];
      delete filters['AvailableBefore'];
      delete filters['HasCoC'];
      delete filters['MinRentalDuration'];
    }

    return filters;
  }

  private getCurrentSavedSearchSignature(): string {
    return this.buildSavedSearchSignature(this.selectedListingMode, this.buildNormalizedSavedSearchFilters());
  }

  private getPersistedSavedSearchSignature(): string | null {
    const stored = this.readSavedSearchSnapshot(this.activeSavedSearchStorageKey)
      ?? this.readSavedSearchSnapshot(this.savedSearchDraftStorageKey);

    if (!stored) {
      return null;
    }

    const normalized = this.normalizeSavedSearchSnapshot(stored);
    if (!normalized) {
      return null;
    }

    return this.buildSavedSearchSignature(normalized.mode, normalized.filters);
  }

  private buildSavedSearchSignature(mode: ListingMode, filters: Record<string, unknown>): string {
    return this.stableStringify({
      mode,
      filters: this.normalizeObjectForSignature(filters)
    });
  }

  private persistActiveSavedSearchSelection(snapshot: SavedSearchSnapshot): void {
    try {
      localStorage.setItem(this.activeSavedSearchStorageKey, JSON.stringify(snapshot));
    } catch {
      // Ignore storage failures.
    }
  }

  private readSavedSearchSnapshot(storageKey: string): SavedSearchSnapshot | null {
    try {
      const raw = localStorage.getItem(storageKey);
      if (!raw) {
        return null;
      }

      const parsed = JSON.parse(raw);
      return this.normalizeSavedSearchSnapshot(parsed);
    } catch {
      return null;
    }
  }

  private normalizeSavedSearchSnapshot(value: unknown): SavedSearchSnapshot | null {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      return null;
    }

    const source = value as Record<string, unknown>;
    const mode = String(source['mode'] || 'all').trim().toLowerCase();
    const normalizedMode: ListingMode = mode === 'rent' || mode === 'buy' || mode === 'auction' ? mode : 'all';

    return {
      mode: normalizedMode,
      filters: this.normalizeSavedSearchFilters(source['filters']),
      savedAt: this.toOptionalString(source['savedAt'])
    };
  }

  private normalizeObjectForSignature(value: unknown): unknown {
    if (Array.isArray(value)) {
      return value.map((item) => this.normalizeObjectForSignature(item));
    }

    if (value && typeof value === 'object') {
      const entries = Object.entries(value as Record<string, unknown>)
        .filter(([, entryValue]) => entryValue !== undefined)
        .sort(([left], [right]) => left.localeCompare(right));

      const normalized: Record<string, unknown> = {};
      for (const [key, entryValue] of entries) {
        normalized[key] = this.normalizeObjectForSignature(entryValue);
      }

      return normalized;
    }

    return value;
  }

  private stableStringify(value: unknown): string {
    return JSON.stringify(this.normalizeObjectForSignature(value));
  }

  private copyStringFilter(target: Record<string, unknown>, key: string, value: unknown): void {
    const normalized = this.toOptionalString(value);
    if (normalized !== undefined) {
      target[key] = normalized;
    }
  }

  private copyNumberFilter(target: Record<string, unknown>, key: string, value: unknown): void {
    const normalized = this.toOptionalNumber(value);
    if (normalized !== undefined) {
      target[key] = normalized;
    }
  }

  private copyBooleanFilter(target: Record<string, unknown>, key: string, value: unknown): void {
    if (value === undefined || value === null || value === '') {
      return;
    }

    target[key] = this.toBoolean(value);
  }

  private getRentalDurationSelectionValue(): number | null {
    if (!this.selectedListingMode || this.selectedListingMode !== 'rent') {
      return this.toNullableNumber(this.filters.MinRentalDuration);
    }

    if (this.minRentalDurationOption === 'custom') {
      return this.minRentalDurationCustom !== null ? this.toNullableNumber(this.minRentalDurationCustom) : this.toNullableNumber(this.filters.MinRentalDuration);
    }

    return this.toNullableNumber(this.filters.MinRentalDuration);
  }

  private getSavedSearchIdentity(): { name: string; email: string } {
    let authUser: any = null;

    try {
      authUser = JSON.parse(String(localStorage.getItem('authUser') || 'null'));
    } catch {
      authUser = null;
    }

    const name = this.firstNonEmptyString(
      localStorage.getItem('fullName'),
      [localStorage.getItem('firstName'), localStorage.getItem('lastName')].filter(Boolean).join(' ').trim(),
      localStorage.getItem('userName'),
      authUser?.name,
      [authUser?.firstName, authUser?.lastName].filter(Boolean).join(' ').trim(),
      authUser?.userName,
      authUser?.username
    );

    const email = this.firstNonEmptyString(
      localStorage.getItem('email'),
      authUser?.email,
      authUser?.emailAddress
    );

    return { name, email };
  }

  selectPropertyType(value?: number): void {
    if (!value) {
      if (this.filters.PropertyType === undefined && !this.filters.PropertyTypes?.length) {
        return;
      }
      delete this.filters.PropertyType;
      delete this.filters.PropertyTypes;
      this.applyFilters();
      return;
    }

    // Picking one type narrows a category down to it.
    if (this.filters.PropertyTypes?.length) {
      delete this.filters.PropertyTypes;
      delete this.filters.PropertyType;
    }

    const numericValue = Number(value);
    const allowed = this.getFilteredPropertyTypeOptions().some(item => item.value === numericValue);
    if (!allowed) {
      return;
    }

    if (this.filters.PropertyType === numericValue) {
      // Clicking the already-selected type again deselects it.
      delete this.filters.PropertyType;
    } else {
      this.filters.PropertyType = numericValue;
    }

    this.applyFilters();
  }

  /** Every type of a category shows as chosen, so the panel says what the results are. */
  isPropertyTypeSelected(value: number): boolean {
    if (this.filters.PropertyTypes?.length) {
      return this.filters.PropertyTypes.includes(value);
    }

    return Number(this.filters.PropertyType || 0) === value;
  }

  getPropertyTypeIcon(value: number): string {
    switch (value) {
      case 1:
        return 'mdi-home';
      case 2:
        return 'mdi-office-building';
      case 3:
        return 'mdi-door';
      case 4:
        return 'mdi-store';
      case 5:
        return 'mdi-domain';
      case 6:
        return 'mdi-forest';
      case 7:
        return 'mdi-map';
      case 8:
        return 'mdi-home-modern';
      case 9:
        return 'mdi-home-floor-1';
      case 10:
        return 'mdi-bed';
      case 11:
        return 'mdi-sofa';
      default:
        return 'mdi-home-outline';
    }
  }

  private setLoadingState(loading: boolean): void {
    this.isLoading = loading;
    this.cdr.markForCheck();
  }

  private isRentalListingMode(): boolean {
    return this.selectedListingMode === 'rent';
  }

  private syncPriceRangeWithListingMode(): void {
    const min = this.getPriceRangeMinLimit();
    const max = this.getPriceRangeMaxLimit();
    this.priceRangeMin = min;
    this.priceRangeMax = max;
    this.updatePriceFilters();
    this.cdr.markForCheck();
  }

  private clampPriceToListingRange(value: number): number {
    const min = this.getPriceRangeMinLimit();
    const max = this.getPriceRangeMaxLimit();
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) {
      return min;
    }

    const rounded = this.roundPriceByListingMode(Math.round(numeric));
    return Math.min(max, Math.max(min, rounded));
  }

  private clampAreaRangeToLimit(value: number): number {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) {
      return this.areaRangeMinLimit;
    }

    return Math.min(this.areaRangeMaxLimit, Math.max(this.areaRangeMinLimit, Math.round(numeric)));
  }

  private syncAreaRangeWithFilters(): void {
    const normalized = this.clampAreaRangeToLimit(this.filters.WithinArea ?? 0);
    this.areaRangeValue = normalized;

    if (normalized > 0) {
      this.filters.WithinArea = normalized;
    } else {
      delete this.filters.WithinArea;
    }
  }

  /**
   * The saved city list, tolerating the single City that older saved searches
   * hold instead.
   */
  private normalizeCityList(value: unknown, fallbackCity: unknown): string[] | undefined {
    // A repeated query parameter arrives as an array when there are several and
    // as a bare string when there is one, so ?Cities=Malwana and
    // ?Cities=Malwana&Cities=Kelaniya reach here as different types. Treating
    // only the array case would have dropped every single-city search on the
    // floor - the commonest search there is.
    const raw = Array.isArray(value) ? value : value === null || value === undefined ? [] : [value];

    const list = raw.map((c) => String(c ?? '').trim()).filter((c) => c.length > 0);

    if (list.length > 0) {
      return Array.from(new Set(list));
    }

    const single = this.toOptionalString(fallbackCity);
    return single ? [single] : undefined;
  }

  /**
   * A category's types, from the URL or a saved search.
   *
   * Repeated parameters arrive as an array, a single one as a bare string -
   * the same as Cities. An older link names a category instead (the home page
   * used to send ?category=residential, or a number); those still open the
   * nearest category rather than an unfiltered search.
   */
  private normalizePropertyTypes(value: unknown, legacyCategory: unknown): number[] | undefined {
    const raw = Array.isArray(value) ? value : value === null || value === undefined ? [] : [value];
    const valid = (n: number) => Number.isInteger(n) && n >= 1 && n <= 11;
    const list = Array.from(new Set(raw.map((v) => Number(v)).filter(valid)));

    if (list.length > 0) {
      return list;
    }

    const legacy = String(legacyCategory ?? '').trim().toLowerCase();
    const named: Record<string, number[]> = {
      residential: [1, 8, 9],
      houses: [1, 8, 9],
      apartments: [2, 3, 11],
      land: [6, 7],
      commercial: [4, 5],
      commertial: [4, 5],
      rooms: [10]
    };

    if (named[legacy]) {
      return named[legacy];
    }

    return valid(Number(legacy)) ? [Number(legacy)] : undefined;
  }

  private normalizeSavedSearchFilters(filters: unknown): Record<string, unknown> {
    if (!filters || typeof filters !== 'object' || Array.isArray(filters)) {
      return {};
    }

    const source = filters as Record<string, unknown>;
    const normalized: Record<string, unknown> = {
      Province: this.toOptionalString(source['Province'] ?? source['province']),
      District: this.toOptionalString(source['District'] ?? source['district']),
      City: this.toOptionalString(source['City'] ?? source['city']),

      // A saved search written before the multi-select carries one City and no
      // Cities. Promoting it into the list means reopening it fills the chips
      // rather than showing an empty field beside results that are filtered.
      Cities: this.normalizeCityList(source['Cities'] ?? source['cities'], source['City'] ?? source['city']),

      WithinArea: this.toOptionalNumber(source['WithinArea'] ?? source['withinArea']),
      Title: this.toOptionalString(source['Title'] ?? source['title']),
      PropertyType: this.toOptionalNumber(source['PropertyType'] ?? source['propertyType']),
      PropertyTypes: this.normalizePropertyTypes(source['PropertyTypes'] ?? source['propertyTypes'], source['category']),
      NoOfRooms: this.toOptionalNumber(source['NoOfRooms'] ?? source['noOfRooms']),
      RoomsNoOrMore: this.toOptionalBoolean(source['RoomsNoOrMore'] ?? source['roomsNoOrMore']),
      NoOfStories: this.toOptionalNumber(source['NoOfStories'] ?? source['noOfStories']),
      StoriesNoOrMore: this.toOptionalBoolean(source['StoriesNoOrMore'] ?? source['storiesNoOrMore']),
      IsAirConditioned: this.toOptionalBoolean(source['IsAirConditioned'] ?? source['isAirConditioned']),
      IsGarage: this.toOptionalBoolean(source['IsGarage'] ?? source['isGarage']),
      CarSpaces: this.toOptionalNumber(source['CarSpaces'] ?? source['carSpaces']),
      LandAreaMin: this.toOptionalNumber(source['LandAreaMin'] ?? source['landAreaMin']),
      LandAreaMax: this.toOptionalNumber(source['LandAreaMax'] ?? source['landAreaMax']),
      NoOfRoomsMin: this.toOptionalNumber(source['NoOfRoomsMin'] ?? source['noOfRoomsMin']),
      NoOfRoomsMax: this.toOptionalNumber(source['NoOfRoomsMax'] ?? source['noOfRoomsMax']),
      minPrice: this.toOptionalNumber(source['minPrice'] ?? source['MinimumValue']),
      maxPrice: this.toOptionalNumber(source['maxPrice'] ?? source['MaximumValue']),
      MinimumValue: this.toOptionalNumber(source['MinimumValue'] ?? source['minPrice']),
      MaximumValue: this.toOptionalNumber(source['MaximumValue'] ?? source['maxPrice']),
      AdvertType: this.toOptionalNumber(source['AdvertType'] ?? source['advertType']),
      IsAuction: this.toOptionalBoolean(source['IsAuction'] ?? source['isAuction']),
      AvailableBefore: this.toOptionalString(source['AvailableBefore'] ?? source['availableBefore']),
      HasCoC: this.toOptionalBoolean(source['HasCoC'] ?? source['hasCoC']),
      MinRentalDuration: this.toOptionalNumber(source['MinRentalDuration'] ?? source['minRentalDuration']),
      bedRooms: this.toOptionalNumber(source['bedRooms'] ?? source['BedRooms']),
      bathRooms: this.toOptionalNumber(source['bathRooms'] ?? source['BathRooms']),
      floorLevel: this.toOptionalNumber(source['floorLevel'] ?? source['FloorLevel']),
      hasWater: this.toOptionalBoolean(source['hasWater'] ?? source['HasWater']),
      hasOnGridElectricity: this.toOptionalBoolean(source['hasOnGridElectricity'] ?? source['HasOnGridElectricity']),
      hasStorageCage: this.toOptionalBoolean(source['hasStorageCage'] ?? source['HasStorageCage']),
      hasElevator: this.toOptionalBoolean(source['hasElevator'] ?? source['HasElevator']),
      petsAllowed: this.toOptionalBoolean(source['petsAllowed'] ?? source['PetsAllowed']),
      heater: this.toOptionalBoolean(source['heater'] ?? source['Heater']),
      dishwasher: this.toOptionalBoolean(source['dishwasher'] ?? source['Dishwasher']),
      heatedWater: this.toOptionalBoolean(source['heatedWater'] ?? source['HeatedWater']),
      solar: this.toOptionalBoolean(source['solar'] ?? source['Solar']),
      ac: this.toOptionalBoolean(source['ac'] ?? source['Ac'])
    };

    const min = this.toNullableNumber(normalized['minPrice'] ?? normalized['MinimumValue']);
    const max = this.toNullableNumber(normalized['maxPrice'] ?? normalized['MaximumValue']);

    if (min !== null) {
      this.priceRangeMin = this.clampPriceToListingRange(min);
    }

    if (max !== null) {
      this.priceRangeMax = this.clampPriceToListingRange(max);
    }

    return normalized;
  }

  private applySavedRentalDurationDraft(): void {
    const value = this.filters.MinRentalDuration;
    if (value === undefined || value === null) {
      this.minRentalDurationOption = '';
      this.minRentalDurationCustom = null;
      return;
    }

    const numeric = Number(value);
    const preset = this.rentalDurationOptions.find((option) => option.value !== 'custom' && Number(option.value) === numeric);
    if (preset) {
      this.minRentalDurationOption = preset.value;
      this.minRentalDurationCustom = null;
      return;
    }

    this.minRentalDurationOption = 'custom';
    this.minRentalDurationCustom = numeric;
  }

  private toOptionalString(value: unknown): string | undefined {
    const normalized = String(value ?? '').trim();
    return normalized !== '' ? normalized : undefined;
  }

  private toOptionalNumber(value: unknown): number | undefined {
    const numeric = Number(value);
    return Number.isFinite(numeric) ? numeric : undefined;
  }

  private toOptionalBoolean(value: unknown): boolean | undefined {
    if (value === undefined || value === null || value === '') {
      return undefined;
    }

    const normalized = String(value).trim().toLowerCase();
    if (normalized === 'true' || normalized === '1') {
      return true;
    }

    if (normalized === 'false' || normalized === '0') {
      return false;
    }

    return typeof value === 'boolean' ? value : undefined;
  }

  private roundPriceByListingMode(value: number): number {
    const safe = Math.max(0, Math.round(value));
    const step = this.isRentalListingMode() ? 10000 : 1000000;
    return Math.round(safe / step) * step;
  }

  private updatePriceFilters(): void {
    // Undefined rather than the floor, for the same reason the ceiling is left
    // undefined below - and this half was missing.
    //
    // The slider opens at the bottom of its scale, and that value was being
    // sent as a real filter on every search whether or not anybody had touched
    // it. In Sell mode that is a silent floor of 100,000 on a search nobody
    // narrowed; in All mode, where the scale used to be the selling one, it
    // hid every rental priced below it - a house at 60,000 a month was
    // unfindable by its own title, and the page said no adverts matched.
    // Rent mode has no floor at all: its one handle is the budget. Checked
    // here, not only in the slider handler, because a search restored from
    // the address bar or a saved search can still carry the minimum the old
    // slider wrote - equal to the maximum, which matched only that one price.
    const min = this.isRentalOnlyMode() || this.isPriceMinUnbounded() ? undefined : this.priceRangeMin;

    this.filters.minPrice = min;
    this.filters.MinimumValue = min;

    // Undefined rather than the ceiling, so "50,000,000+" really is open ended.
    const max = this.isPriceMaxUnbounded() ? undefined : this.priceRangeMax;

    this.filters.maxPrice = max;
    this.filters.MaximumValue = max;
  }

  /** The handle is still at the bottom of the scale, so no floor was asked for. */
  private isPriceMinUnbounded(): boolean {
    return this.priceRangeMin <= this.getPriceRangeMinLimit();
  }

  /**
   * One search result, in the shape the card template reads.
   *
   * Its own method so the promoted fallback renders through exactly the same
   * mapping - two of these would be two sets of card bugs.
   */
  private toResultCard(item: any): any {
    const advert = item?.advert ?? item?.Advert ?? {};
    const property = item?.property ?? item?.Property ?? {};
    const minimumPrice = this.toNullableNumber(this.pickFirst(
      item?.minimumPrice,
      item?.MinimumPrice,
      advert?.minimumPrice,
      advert?.MinimumPrice,
      item?.minimumValue,
      item?.MinimumValue,
      advert?.minimumValue,
      advert?.MinimumValue,
      property?.value,
      property?.Value
    ));
    const maximumPrice = this.toNullableNumber(this.pickFirst(
      item?.maximumPrice,
      item?.MaximumPrice,
      advert?.maximumPrice,
      advert?.MaximumPrice,
      item?.maximumValue,
      item?.MaximumValue,
      advert?.maximumValue,
      advert?.MaximumValue
    ));
    const price = this.toNullableNumber(this.pickFirst(
      item?.price,
      item?.Price,
      advert?.price,
      advert?.Price,
      minimumPrice
    ));

    return {
      ...item,
      isFavourite: this.toBoolean(item?.isFavourite ?? item?.IsFavourite),
      title: this.firstNonEmptyString(item?.title, item?.Title, advert?.title, advert?.Title, property?.name, property?.Name, item?.name, item?.address),
      description: this.firstNonEmptyString(item?.description, item?.Description, advert?.description, advert?.Description, property?.description, property?.Description),
      area: this.pickFirst(item?.area, item?.Area, item?.squareFootage, item?.SquareFootage, item?.squareFeet, item?.SquareFeet, property?.squareFeet, property?.SquareFeet),
      bedrooms: this.pickFirst(item?.bedrooms, item?.Bedrooms, item?.bedRooms, item?.BedRooms, property?.bedRooms, property?.BedRooms, item?.beds),
      bathrooms: this.pickFirst(item?.bathrooms, item?.Bathrooms, item?.bathRooms, item?.BathRooms, property?.bathRooms, property?.BathRooms, item?.baths),
      minimumPrice,
      maximumPrice,
      price,
      priceRange: this.buildPriceRangeLabel(price, minimumPrice, maximumPrice),
      locationLine: this.cardLocation(item, property),

      // What the API now says about a paid promotion. Read here rather than
      // left to the spread, so a card built from either source carries it.
      // The public identifier the card links by. The row id stays for the
      // calls that still take one.
      advertCode: this.firstNonEmptyString(item?.advertCode, item?.AdvertCode),
      isFeatured: this.toBoolean(item?.isFeatured ?? item?.IsFeatured),
      featureType: item?.featureType ?? item?.FeatureType ?? null,
      closedAs: item?.closedAs ?? item?.ClosedAs ?? null,
      isUnderOffer: item?.isUnderOffer ?? item?.IsUnderOffer ?? false,
    };
  }

  /**
   * Where the property is, for the line under the card's title.
   *
   * Search has always sent it, nested in the property, but the card read only
   * top-level fields the API does not send - so every card said "Location
   * details available on open".
   *
   * The property's name comes first: the API composes it from the address
   * (unit, street, city, district, province, postcode) and leaves out a
   * withheld street, and an advert whose address changes moves to another
   * property, so it never goes stale. The address itself stands in for a
   * property with no name; the card's copy of it is partial, which is why it
   * is second.
   */
  private cardLocation(item: any, property: any): string {
    const name = this.firstNonEmptyString(property?.name, property?.Name);

    if (name && !/unknown street/i.test(name)) {
      return name;
    }

    return addressLine(property?.address ?? property?.Address ?? item?.address ?? null);
  }

  private handleApiResponse(data: any): void {
    const entities = data?.responseBody?.content?.entities || [];
    this.adverts = entities.map((item: any) => this.toResultCard(item));

    this.updatePaginationData(data);
    this.generatePageNumbers();
    this.preCacheImages(entities);

    this.cdr.markForCheck();

    this.blendInRecommendations();

    if (this.adverts.length === 0) {
      this.loadFeaturedFallback();
    } else {
      this.featuredFallback = [];
    }
  }

  /**
   * What is being promoted right now, for a search that matched nothing.
   *
   * An empty page is a dead end: it tells somebody their filters were wrong
   * and gives them nothing to look at and nowhere to go. The promoted listings
   * are what the platform has to show when it has nothing that was asked for,
   * and the message above them says exactly that, so the cards are never read
   * as results.
   *
   * Deliberately unfiltered apart from the promotion itself - reapplying the
   * criteria that just matched nothing would usually match nothing again.
   */
  private loadFeaturedFallback(): void {
    this.advertService
      .getAdverts({
        Filters: { IsFeatured: true },
        Paging: { PageNo: 1, PageSize: this.featuredFallbackSize },
        Sorting: []
      })
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (data: any) => {
          // Only while the page is still empty. A second search can land while
          // this one is in flight, and promoted cards sitting under real
          // results would read as part of them.
          if (this.adverts.length > 0) {
            this.featuredFallback = [];
            return;
          }

          this.featuredFallback = (data?.responseBody?.content?.entities || [])
            .map((item: any) => this.toResultCard(item));
          this.cdr.markForCheck();
        },

        // Quietly. The page has already said there were no matches, which is
        // the part the visitor needs; a failed extra is not worth an error on
        // top of it.
        error: () => {
          this.featuredFallback = [];
          this.cdr.markForCheck();
        }
      });
  }

  /**
   * Weaves suggestions into the results that just came back.
   *
   * Deliberately after the page has drawn, and deliberately unable to fail. The
   * search is the thing the visitor asked for; recommendations are an extra
   * that arrives a moment later and rearranges nothing if it does not.
   *
   * The results already on screen are sent as exclusions, so the strip cannot
   * suggest what is sitting three rows above it.
   */
  private blendInRecommendations(): void {
    const shown = this.adverts
      .map(item => Number(item?.id))
      .filter(id => Number.isFinite(id) && id > 0);

    // Nothing to weave between. An empty result page gets suggestions of its
    // own further down, not injected rows.
    if (shown.length === 0) {
      this.recommendedForYou = [];
      return;
    }

    this.recommendations
      .getRecommendations({
        count: 4,
        listingType: this.selectedListingMode === 'rent' ? 'Rent' : 'Sale',
        suburb: this.filters?.Cities?.[0] || this.filters?.City || null,
        district: this.filters?.District || null,
        excludeIds: shown
      })
      .pipe(takeUntil(this.destroy$))
      .subscribe(cards => {
        if (!cards.length) {
          return;
        }

        this.adverts = this.interleave(this.adverts, cards.map(c => this.toCardItem(c)));
        this.cdr.markForCheck();
      });
  }

  /**
   * Suggestions placed between the results rather than in a block after them.
   *
   * Two reasons. A strip below the fold is a strip nobody reaches, and the
   * first few results are the ones somebody is actually reading - a suggestion
   * next to them is being compared against them, which is when it is useful.
   *
   * The first is held back to position three so the top of the page is what was
   * searched for, and the rest are spaced so no two ever sit together.
   */
  private interleave(results: any[], suggestions: any[]): any[] {
    const firstAt = 3;
    const gap = 4;

    // Only as many as the page has room for. Anything that does not fit
    // between results is dropped rather than piled at the bottom: a block of
    // four suggestions under a page of five results stops being a suggestion
    // and becomes a second, worse set of results.
    const slots: number[] = [];

    for (let position = firstAt; position <= results.length; position += gap) {
      slots.push(position);
    }

    // A page too short for even one slot still gets a single suggestion at the
    // end, which is the case where somebody's search found almost nothing and
    // an alternative is most useful.
    if (slots.length === 0) {
      return suggestions.length > 0 ? [...results, suggestions[0]] : results;
    }

    const usable = suggestions.slice(0, slots.length);
    const blended: any[] = [];
    let next = 0;

    for (let i = 0; i < results.length; i++) {
      blended.push(results[i]);

      if (next < usable.length && i + 1 === slots[next]) {
        blended.push(usable[next]);
        next++;
      }
    }

    return blended;
  }

  /**
   * A cached card in the shape the result template already reads.
   *
   * Mapped here rather than given its own template: a suggestion that looks
   * different from a result reads as an advertisement and gets ignored. The
   * only difference is the flag, which draws one quiet label.
   */
  private toCardItem(card: RecommendedAd): any {
    return {
      id: card.id,
      isRecommendation: true,
      recommendationReason: card.suburb
        ? `Similar to what you have been viewing in ${card.suburb}`
        : 'Picked for you',

      title: card.title,
      image: card.image || '',
      price: card.price,
      minimumPrice: card.price,
      maximumPrice: card.maxPrice,
      priceRange: '',
      area: card.area,
      bedrooms: card.bedrooms,
      bathrooms: card.bathrooms,
      city: card.suburb,
      cityName: card.suburb,
      district: card.district,

      // The recommender's cache keeps the area, not the street - which is all
      // a suggestion needs to say where it is.
      locationLine: [...new Set([card.suburb, card.district].map((part) => String(part ?? '').trim()).filter(Boolean))].join(', '),
      propertyType: card.propertyType,
      isDemo: card.isDemo === true,

      // The template reads the numeric advert type rather than the words the
      // cache stores, so it is converted here rather than the template being
      // taught a second vocabulary.
      advertType: card.listingType === 'Rent'
        ? (card.isAuction ? 4 : 1)
        : (card.isAuction ? 2 : 3),

      isFeatured: card.isFeatured,
      featureType: card.featureType,
      isFavourite: false,

      agent: card.agentName
        ? {
            name: card.agentName,
            logoImage: card.agentLogo,
            colorCode: card.agentColor,
            isStandalone: false
          }
        : null
    };
  }

  /** Suggestions held for the empty-results case, where there is nothing to weave into. */
  recommendedForYou: any[] = [];

  /** Promoted listings shown in place of a search that matched nothing. */
  featuredFallback: any[] = [];

  /**
   * Card details worked out once per result.
   *
   * Keyed by the result object, which every response builds fresh - so a new
   * search cannot read a previous one's answers, and nothing has to be
   * invalidated by hand. Both of these are read several times per card by the
   * template, and both walk a long list of candidate field names to produce
   * one string.
   */
  private readonly creatorCache = new WeakMap<object, CreatorInfo>();
  private readonly brandCache = new WeakMap<object, AgencyBrand>();
  private readonly factsCache = new WeakMap<object, CardFact[]>();

  /** How many the fallback shows. Enough to browse, not a second search. */
  private readonly featuredFallbackSize = 6;

  /**
   * What the results column renders.
   *
   * The real results whenever there are any; otherwise the promoted listings,
   * under a message saying they are not what was searched for.
   */
  get displayedAdverts(): any[] {
    return this.adverts.length > 0 ? this.adverts : this.featuredFallback;
  }

  /** Showing promotions because nothing matched. Pagination means nothing here. */
  get isShowingFeaturedFallback(): boolean {
    return this.adverts.length === 0 && this.featuredFallback.length > 0;
  }

  /**
   * The four - or two - facts a card states about a property.
   *
   * What matters depends on what is being sold. Bedrooms and bathrooms are the
   * whole answer for a house and say nothing at all about a block of land,
   * where the questions are how big it is and whether it has a certificate of
   * compliance. One fixed set of columns could only ever be right for one of
   * them, and the card was showing "Beds: N/A" on empty land.
   *
   * Storeys join the residential set because they separate two houses of the
   * same floor area, which is the comparison somebody is actually making.
   */
  getCardFacts(item: any): CardFact[] {
    if (item && typeof item === 'object') {
      const cached = this.factsCache.get(item);

      if (cached) {
        return cached;
      }
    }

    const facts = this.buildCardFacts(item);

    if (item && typeof item === 'object') {
      this.factsCache.set(item, facts);
    }

    return facts;
  }

  private buildCardFacts(item: any): CardFact[] {
    const property = item?.property ?? item?.Property ?? {};

    // The search sends the enum's number; the recommendation cache sends its
    // name, because that is what the scorer compares. Both arrive on this page,
    // and a card built from the second was falling through to the residential
    // set - "Beds: —" on a block of land.
    const type = this.resolvePropertyType(this.pickFirst(
      property?.propertyType,
      property?.PropertyType,
      item?.propertyType,
      item?.PropertyType
    ));

    const area: CardFact = {
      label: 'Area',
      icon: 'uil uil-compress-arrows',
      value: this.factNumber(
        this.pickFirst(item?.area, item?.squareFootage, item?.sqf, property?.squareFeet, property?.SquareFeet),
        item?.areaUnit || 'sq ft'
      )
    };

    // Land, and the commercial version of it. Nothing about rooms applies.
    if (type === 6 || type === 7) {
      return [
        area,
        {
          label: 'CoC',
          icon: 'mdi mdi-certificate-outline',
          value: this.factYesNo(
            this.pickFirst(property?.hasCoC, property?.HasCoC, item?.hasCoC, item?.HasCoC),
            'Ready',
            'Not ready'
          )
        }
      ];
    }

    const baths: CardFact = {
      label: 'Baths',
      icon: 'uil uil-bath',
      value: this.factNumber(this.pickFirst(item?.bathrooms, item?.baths, property?.bathRooms, property?.BathRooms))
    };

    const storeys: CardFact = {
      label: 'Storeys',
      icon: 'mdi mdi-stairs',
      value: this.factNumber(this.pickFirst(property?.noOfStories, property?.NoOfStories, item?.noOfStories, item?.NoOfStories))
    };

    // Somewhere people work rather than sleep, so bedrooms make way for the
    // compliance question a commercial buyer asks first.
    if (type === 4 || type === 5) {
      return [
        area,
        storeys,
        baths,
        {
          label: 'CoC',
          icon: 'mdi mdi-certificate-outline',
          value: this.factYesNo(
            this.pickFirst(property?.hasCoC, property?.HasCoC, item?.hasCoC, item?.HasCoC),
            'Ready',
            'Not ready'
          )
        }
      ];
    }

    return [
      {
        label: 'Beds',
        icon: 'uil uil-bed-double',
        value: this.factNumber(this.pickFirst(item?.bedrooms, item?.beds, property?.bedRooms, property?.BedRooms))
      },
      baths,
      storeys,
      area
    ];
  }

  /**
   * The property type as a number, whichever way it was written.
   *
   * Matched against the same list the filter panel offers, so the two cannot
   * drift apart.
   */
  private resolvePropertyType(value: unknown): number | null {
    const asNumber = this.toNullableNumber(value);

    if (asNumber !== null) {
      return asNumber;
    }

    const name = String(value ?? '').trim().toLowerCase().replace(/\s+/g, '');

    if (!name) {
      return null;
    }

    const match = this.propertyTypeOptions.find(
      option => option.label.toLowerCase().replace(/\s+/g, '') === name
    );

    return match?.value ?? null;
  }

  /** A number for the summary panel, or a dash where there is no answer. */
  private factNumber(value: unknown, unit = ''): string {
    const parsed = this.toNullableNumber(value);

    if (parsed === null || parsed <= 0) {
      return '—';
    }

    return unit ? `${parsed} ${unit}` : String(parsed);
  }

  /**
   * A yes or no, kept apart from "nobody said".
   *
   * A blank is not a no: an advert that never answered the compliance question
   * must not be read as one that answered it in the negative.
   */
  private factYesNo(value: unknown, yes: string, no: string): string {
    if (value === true || value === 'true' || value === 1 || value === '1') {
      return yes;
    }

    if (value === false || value === 'false' || value === 0 || value === '0') {
      return no;
    }

    return '—';
  }

  /**
   * The deal is done. The listing stays in the results until its owner takes
   * it down, so the card has to say so.
   */
  getClosedLabel(item: any): string {
    const closed = String(item?.closedAs ?? item?.ClosedAs ?? '').trim();

    return closed.toLowerCase() === 'rented'
      ? 'Rented'
      : closed.toLowerCase() === 'sold' ? 'Sold' : '';
  }

  /**
   * An applicant has been accepted and the paperwork is under way.
   *
   * Still listed, still worth enquiring about: an offer is not a tenancy, and
   * references fail often enough that a property pulled from the site the
   * moment somebody was accepted has to be re-listed surprisingly often. The
   * card says where it has got to instead of vanishing.
   */
  isUnderOffer(item: any): boolean {
    return this.toBoolean(item?.isUnderOffer ?? item?.IsUnderOffer);
  }

  /** A promotion that is being paid for right now. */
  isFeaturedCard(item: any): boolean {
    return this.toBoolean(item?.isFeatured ?? item?.IsFeatured);
  }

  /**
   * What the badge says.
   *
   * The tiers are what the seller bought rather than anything a buyer has a use
   * for, so the loudest two get their own word and the rest read as featured.
   */
  getFeatureLabel(item: any): string {
    const type = String(item?.featureType ?? item?.FeatureType ?? '').trim().toLowerCase();

    if (type === 'spotlight') {
      return 'Spotlight';
    }

    if (type === 'urgent') {
      return 'Urgent';
    }

    return 'Featured';
  }

  /**
   * A card was opened. Records what it was before following the link.
   *
   * Fire and forget: the navigation happens regardless, and a signal that does
   * not reach the server costs a slightly worse suggestion tomorrow.
   */
  /**
   * The name behind a property type id.
   *
   * The filters carry the id, the cache stores the name, and the recommender
   * compares names - so the translation happens once, here, rather than the
   * server being taught to speak in the front end's numbers.
   */
  /**
   * What kind of property a card is, by its type's label and icon. The card
   * carries the type as the enum's name ("Bunglow", "ApartmentUnit") or, from
   * older paths, its number; either finds the same option.
   */
  cardPropertyType(item: any): { label: string; icon: string } | null {
    const raw = item?.property?.propertyType ?? item?.Property?.PropertyType ?? item?.propertyType ?? item?.PropertyType;
    const names = ['House', 'Apartment', 'ApartmentUnit', 'Commercial', 'OfficeComplex', 'Land',
      'CommercialLand', 'Villa', 'Bunglow', 'Room', 'StudioApartment'];
    const value = typeof raw === 'number' ? raw : names.indexOf(String(raw ?? '').trim()) + 1;
    const option = this.propertyTypeOptions.find((o) => o.value === value);

    return option ? { label: option.label, icon: this.getPropertyTypeIcon(option.value) } : null;
  }

  private propertyTypeName(value: number | null | undefined): string | null {
    if (value == null) {
      return null;
    }

    return this.propertyTypeOptions.find(option => option.value === value)?.label ?? null;
  }

  onCardOpened(item: any): void {
    this.recommendations.record({
      action: 'click',
      advertId: Number(item?.id) || null,
      suburb: item?.city || item?.cityName || item?.suburb || null,
      district: item?.district || null,
      propertyType: item?.propertyType || item?.PropertyType || null,
      bedrooms: this.toNullableNumber(item?.bedrooms ?? item?.beds),
      listingType: this.selectedListingMode === 'rent' ? 'Rent' : 'Sale',
      price: this.toNullableNumber(item?.price ?? item?.minimumPrice)
    });
  }

  /**
   * "Not interested." Removes the card and tells the server why.
   *
   * The click is stopped from reaching the row, which is a link - dismissing
   * something must not open it.
   */
  dismissRecommendation(item: any, event: Event): void {
    event.preventDefault();
    event.stopPropagation();

    this.recommendations.record({
      action: 'dismiss',
      advertId: Number(item?.id) || null,
      suburb: item?.city || item?.cityName || null,
      propertyType: item?.propertyType || null,
      bedrooms: this.toNullableNumber(item?.bedrooms),
      listingType: this.selectedListingMode === 'rent' ? 'Rent' : 'Sale'
    });

    this.adverts = this.adverts.filter(a => a !== item);
    this.cdr.markForCheck();
  }

  isFavourite(item: any): boolean {
    return this.toBoolean(item?.isFavourite ?? item?.IsFavourite);
  }

  isFavouritePending(item: any): boolean {
    const advertId = this.toNumber(item?.id);
    return advertId > 0 && this.favouritePendingIds.has(advertId);
  }

  getListingTypeLabel(item: any): string {
    const advertType = this.toNumber(item?.advertType ?? item?.AdvertType);

    if (advertType === 1) {
      return 'Rent';
    }

    if (advertType === 2) {
      return 'Sell Auction';
    }

    if (advertType === 3) {
      return 'Sell Private';
    }

    if (advertType === 4) {
      return 'Rent Auction';
    }

    return 'Other';
  }

  getListingTypeClass(item: any): string {
    const advertType = this.toNumber(item?.advertType ?? item?.AdvertType);

    if (advertType === 1) {
      return 'listing-type listing-type--rental';
    }

    if (advertType === 2) {
      return 'listing-type listing-type--sell-auction';
    }

    if (advertType === 3) {
      return 'listing-type listing-type--sell-private';
    }

    if (advertType === 4) {
      return 'listing-type listing-type--rental-auction';
    }

    return 'listing-type listing-type--other';
  }

  private isAuctionListing(item: any): boolean {
    const advertType = this.toNumber(item?.advertType ?? item?.AdvertType);
    const isAuction = this.toBoolean(item?.isAuction ?? item?.IsAuction);
    return isAuction || advertType === 2 || advertType === 4;
  }

  private isRentListing(item: any): boolean {
    const advertType = this.toNumber(item?.advertType ?? item?.AdvertType);
    return advertType === 1;
  }

  toggleFavourite(event: Event, item: any): void {
    event.preventDefault();
    event.stopPropagation();

    if (!this.authService.loggedIn()) {
      this.router.navigate(['/auth/login']);
      return;
    }

    const advertId = this.toNumber(item?.id);
    if (advertId <= 0 || this.favouritePendingIds.has(advertId)) {
      return;
    }

    const currentlyFavourite = this.isFavourite(item);
    item.isFavourite = !currentlyFavourite;
    this.favouritePendingIds.add(advertId);
    this.cdr.markForCheck();

    const request$ = currentlyFavourite
      ? this.advertService.removeFavourite(advertId)
      : this.advertService.addFavourite(advertId);

    request$
      .pipe(
        takeUntil(this.destroy$),
        finalize(() => {
          this.favouritePendingIds.delete(advertId);
          this.cdr.markForCheck();
        })
      )
      .subscribe({
        error: () => {
          item.isFavourite = currentlyFavourite;
          this.cdr.markForCheck();
        }
      });
  }

  /**
   * Sends an amenity filter only when it is actually being asked for.
   *
   * A checkbox has two states and the filter has three: wanted, not wanted, and
   * not asked about. Off is the third of those, and the only way to say that to
   * the API is to leave the field out.
   */
  private applyAmenityFlag(canonical: 'IsAirConditioned' | 'IsGarage', alias: string): void {
    if (this.toBoolean(this.filters[canonical])) {
      this.filters[canonical] = true;
      (this.filters as any)[alias] = true;
      return;
    }

    delete this.filters[canonical];
    delete (this.filters as any)[alias];
  }

  private toBoolean(value: unknown): boolean {
    if (typeof value === 'boolean') {
      return value;
    }

    const normalized = String(value ?? '').trim().toLowerCase();
    return normalized === 'true' || normalized === '1' || normalized === 'yes';
  }

  private toNumber(value: unknown): number {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }

  private toNullableNumber(value: unknown): number | null {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }

  private pickFirst(...values: unknown[]): unknown {
    for (const value of values) {
      if (value === null || value === undefined) {
        continue;
      }

      if (typeof value === 'string' && value.trim() === '') {
        continue;
      }

      return value;
    }

    return null;
  }

  private firstNonEmptyString(...values: unknown[]): string {
    for (const value of values) {
      const normalized = String(value ?? '').trim();
      if (normalized) {
        return normalized;
      }
    }

    return '';
  }

  private formatCurrency(value: number): string {
    return new Intl.NumberFormat('en-LK', { maximumFractionDigits: 0 }).format(value);
  }

  private buildPriceRangeLabel(price: number | null, minimumPrice: number | null, maximumPrice: number | null): string {
    const min = minimumPrice ?? price;
    if (min === null || min <= 0) {
      return 'Contact for Price';
    }

    if (maximumPrice !== null && maximumPrice > min) {
      return `LKR ${this.formatCurrency(min)} - ${this.formatCurrency(maximumPrice)}`;
    }

    return `LKR ${this.formatCurrency(min)}`;
  }

  getCardPriceLabel(item: any): string {
    const minimumPrice = this.toNullableNumber(this.pickFirst(item?.minimumPrice, item?.MinimumPrice, item?.minimumValue, item?.MinimumValue, item?.price, item?.Price));
    const maximumPrice = this.toNullableNumber(this.pickFirst(item?.maximumPrice, item?.MaximumPrice, item?.maximumValue, item?.MaximumValue));
    const price = this.toNullableNumber(this.pickFirst(item?.price, item?.Price, minimumPrice));
    const fallbackRange = this.firstNonEmptyString(item?.priceRange, item?.PriceRange);

    const computed = this.buildPriceRangeLabel(price, minimumPrice, maximumPrice);
    if (computed !== 'Contact for Price') {
      return computed + this.rentPeriodSuffix(item);
    }

    return fallbackRange || computed;
  }

  /**
   * The period a rent covers, as a suffix - "per week", "per month".
   *
   * Only where the advert actually states one. A rental posted before the form
   * asked carries no period, and a recommendation card is built from a cached
   * summary that does not include it; in both cases the price is shown bare,
   * exactly as it is shown today, rather than being labelled with a period
   * nobody chose. Inventing "per month" for an advert that turns out to be a
   * weekly holiday let is the mistake this whole field exists to prevent.
   */
  private rentPeriodSuffix(item: any): string {
    const frequency = this.toNullableNumber(
      this.pickFirst(item?.rentalFrequency, item?.RentalFrequency));

    const key = frequency
      ? AdvertComponent.RENT_PERIOD_KEYS[frequency]
      : null;

    return key ? ` ${this.i18n.t(key)}` : '';
  }

  private static readonly RENT_PERIOD_KEYS: Record<number, string> = {
    1: 'form.perWeek',
    2: 'form.perMonth',
    3: 'form.perQuarter',
    4: 'form.perYear'
  };


  /**
   * Who listed this, for the card's profile panel.
   *
   * Cached: the template reads six fields off it, and the panel is the most
   * expensive thing on the card to work out.
   */
  getCreatorInfo(item: any): CreatorInfo {
    if (!item || typeof item !== 'object') {
      return this.buildCreatorInfo(item);
    }

    const cached = this.creatorCache.get(item);

    if (cached) {
      return cached;
    }

    const built = this.buildCreatorInfo(item);
    this.creatorCache.set(item, built);

    return built;
  }

  /**
   * The agency behind a card - colour, mark and name in one answer.
   *
   * Cached for the same reason as the creator: the photograph's brand band, the
   * chips beside it and the profile panel all ask, and each question used to
   * walk the candidate fields again.
   */
  getBrand(item: any): AgencyBrand {
    if (!item || typeof item !== 'object') {
      return this.buildBrand(item);
    }

    const cached = this.brandCache.get(item);

    if (cached) {
      return cached;
    }

    const built = this.buildBrand(item);
    this.brandCache.set(item, built);

    return built;
  }

  private buildBrand(item: any): AgencyBrand {
    const colour = this.getAgencyColour(item);

    return {
      has: colour.length > 0,
      colour,
      logo: this.mediaVariant(this.getAgencyLogo(item), 'thumb'),
      name: this.getAgencyName(item),
      isLight: this.isLightColour(colour)
    };
  }

  private buildCreatorInfo(item: any): CreatorInfo {
    const creator = this.pickCreatorSource(item);
    const firstName = this.firstNonEmptyString(creator?.firstName, creator?.FirstName);
    const lastName = this.firstNonEmptyString(creator?.lastName, creator?.LastName);
    const fullName = this.firstNonEmptyString(
      creator?.fullName,
      creator?.FullName,
      [firstName, lastName].filter(Boolean).join(' ').trim(),
      creator?.name,
      creator?.Name,
      creator?.userName,
      creator?.username,
      item?.createdByUserName,
      item?.CreatedByUserName,
      item?.creatorName,
      item?.CreatorName,
      'Advert Creator'
    );

    // Who they answer to decides both the line under their name and the
    // picture behind it.
    //
    // A private seller has an Agent row too - registration gives everybody one
    // - so its existence proves nothing. The standalone flag is the only thing
    // that separates somebody's own listing from an agency's.
    const agency = item?.agent ?? item?.Agent;
    const worksForAgency = !!agency && !(agency.isStandalone ?? agency.IsStandalone);

    const role = worksForAgency
      ? this.firstNonEmptyString(
          agency.title,
          agency.Title,
          agency.name,
          agency.Name,
          'Real Estate Agent'
        )
      : 'Private Seller';

    // The absolute URL first.
    //
    // The relative one is a storage key - "Agents//Agent/61/profile/x.jpg" -
    // and putting it in a src resolves it against the current route, which 404s
    // and lands in the error handler that substitutes a house photograph. Every
    // listing was showing a picture of a building where the person should be.
    const image = this.firstNonEmptyString(
      creator?.profileImage,
      creator?.ProfileImage,
      creator?.profileImageRelative,
      creator?.ProfileImageRelative,
      creator?.avatar,
      creator?.Avatar,
      creator?.avatarUrl,
      creator?.AvatarUrl,
      creator?.image,
      creator?.Image,
      creator?.photo,
      creator?.Photo,
      item?.createdByProfileImage,
      item?.CreatedByProfileImage,
      item?.creatorProfileImage,
      item?.CreatorProfileImage
    );

    // The header behind their picture. An employee wears their agency's, which
    // is the branding a buyer is being asked to trust; a private seller wears
    // whatever they chose for their own profile.
    //
    // Never the property's. Everything read here belongs to a person or an
    // agency, so nothing can reach item.coverImage and put the house behind
    // their face.
    const cover = worksForAgency
      ? this.firstNonEmptyString(
          agency.coverImage,
          agency.CoverImage,
          creator?.coverImage,
          creator?.CoverImage
        )
      : this.firstNonEmptyString(
          creator?.coverImage,
          creator?.CoverImage,
          creator?.coverImageRelative,
          creator?.CoverImageRelative,
          creator?.coverPhoto,
          creator?.CoverPhoto
        );

    // Read for the contact button, not to be shown. An address on a public
    // results page is an address a scraper has.
    const email = this.firstNonEmptyString(
      creator?.email,
      creator?.Email,
      item?.createdByEmail,
      item?.CreatedByEmail
    );

    const badge = this.firstNonEmptyString(
      creator?.userCode,
      creator?.UserCode,
      creator?.agentCode,
      creator?.AgentCode,
      creator?.userName,
      creator?.username,
      'Verified'
    );

    return {
      name: fullName,
      role,

      // Sized for where they are drawn. A results page paints a 46 pixel
      // avatar and a 48 pixel band; without this it downloads the full
      // photograph for both, ten times over.
      image: this.mediaVariant(image, 'thumb'),
      cover: this.mediaVariant(cover, 'cover'),

      email,
      badge,
      initials: this.buildCreatorInitials(fullName),

      // Read off the person, never off the agency: two employees of the same
      // agency have to reach two different pages.
      userName: this.firstNonEmptyString(
        creator?.userName,
        creator?.UserName,
        creator?.username,
        item?.createdByUserName,
        item?.CreatedByUserName
      ),
    };
  }

  /**
   * The same picture at the size this page actually draws it.
   *
   * Both of the platform's image URLs carry the size as a segment right after
   * their base - /i/thumb/{token} and /media-api/Images/thumb/{key} - and the
   * media API falls back to the original whenever the derived size is missing.
   * So this is always a working URL, and only ever a smaller one.
   *
   * Anything that is not one of those two shapes is handed back untouched: an
   * external avatar or a data URI has no variants to ask for.
   */
  private mediaVariant(url: string, variant: 'thumb' | 'cover'): string {
    const value = String(url || '').trim();

    if (!value) {
      return '';
    }

    const match = /^(https?:\/\/[^/]+(?:\/i\/|\/media-api\/Images\/))(.*)$/i.exec(value);

    if (!match) {
      return value;
    }

    const tail = match[2];

    // Already asking for a size. Asking twice would look for a folder called
    // "thumb" inside the thumbnails.
    if (/^(thumb|cover)\//i.test(tail)) {
      return value;
    }

    return `${match[1]}${variant}/${tail}`;
  }

  /**
   * The agency's mark for a card, or empty.
   *
   * Empty for a private seller: registration gives every seller an Agent row,
   * so its presence says nothing on its own - only the standalone flag does.
   */
  getAgencyLogo(item: any): string {
    const agency = item?.agent ?? item?.Agent;

    if (!agency || agency.isStandalone || agency.IsStandalone) {
      return '';
    }

    return this.firstNonEmptyString(
      agency.logoImage,
      agency.LogoImage,
      agency.profileImage,
      agency.ProfileImage
    );
  }

  getAgencyName(item: any): string {
    const agency = item?.agent ?? item?.Agent;
    return this.firstNonEmptyString(agency?.name, agency?.Name);
  }

  /**
   * The agency's own colour, as set on its settings page.
   *
   * Falls back to the site navy rather than to nothing: a strip that appears
   * for some listings and not others reads as a rendering fault, where a strip
   * in a default colour just reads as a listing from an agency that has not
   * picked one yet.
   */
  getAgencyColour(item: any): string {
    const agency = item?.agent ?? item?.Agent;

    if (!agency || agency.isStandalone || agency.IsStandalone) {
      return '';
    }

    const colour = this.firstNonEmptyString(agency.colorCode, agency.ColorCode).trim();

    return /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(colour) ? colour : '#103e7b';
  }

  /**
   * Whether a brand colour is light enough that white text on it would not be
   * readable. Standard relative-luminance test, so an agency that picks pale
   * yellow still gets a legible name.
   */
  isLightColour(hex: string): boolean {
    const value = (hex || '').replace('#', '');

    if (value.length !== 3 && value.length !== 6) {
      return false;
    }

    const full = value.length === 3
      ? value.split('').map((c) => c + c).join('')
      : value;

    const r = parseInt(full.slice(0, 2), 16);
    const g = parseInt(full.slice(2, 4), 16);
    const b = parseInt(full.slice(4, 6), 16);

    return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.65;
  }

  private pickCreatorSource(item: any): any {
    return item?.postedUser
      || item?.PostedUser
      || item?.creator
      || item?.Creator
      || item?.createdByUser
      || item?.CreatedByUser
      || item?.agent
      || item?.Agent
      || item?.user
      || item?.User
      || {};
  }

  private buildCreatorInitials(name: string): string {
    const parts = String(name ?? '')
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2);

    if (parts.length === 0) {
      return 'AC';
    }

    return parts.map(part => part.charAt(0).toUpperCase()).join('');
  }

  private handleApiError(err: any): void {
    console.error("Error fetching Listings:", err);
    this.cdr.markForCheck();
  }

  private updatePaginationData(data: any): void {
    const pagination = data?.responseBody?.content?.pagination;

    if (pagination) {
      this.currentPage = pagination.pageNo || 1;
      this.totalPages = Math.max(1, pagination.pageCount || 0);
      this.totalItems = pagination.totalRowCount || 0;
      this.paginationFlags = {
        firstPage: pagination.firstPage,
        previousPage: pagination.previousPage,
        nextPage: pagination.nextPage,
        lastPage: pagination.lastPage
      };
    } else {
      this.totalItems = data?.responseBody?.content?.totalElements || 0;
      this.totalPages = Math.max(1, data?.responseBody?.content?.totalPages || 0);
      this.paginationFlags = {
        firstPage: this.currentPage === 1,
        previousPage: this.currentPage > 1,
        nextPage: this.currentPage < this.totalPages,
        lastPage: this.currentPage === this.totalPages
      };
    }
  }

  // Generate page numbers for pagination
  generatePageNumbers(): void {
    this.pages = [];
    const maxVisiblePages = 5;
    let startPage = Math.max(1, this.currentPage - Math.floor(maxVisiblePages / 2));
    let endPage = Math.min(this.totalPages, startPage + maxVisiblePages - 1);

    if (endPage - startPage + 1 < maxVisiblePages) {
      startPage = Math.max(1, endPage - maxVisiblePages + 1);
    }

    for (let i = startPage; i <= endPage; i++) {
      this.pages.push(i);
    }
  }

  // Navigate to specific page
  goToPage(page: number): void {
    if (page >= 1 && page <= this.totalPages && page !== this.currentPage) {
      this.currentPage = page;
      this.getAdvertsList();
    }
  }

  // Navigate to previous page
  previousPage(): void {
    if (this.currentPage > 1) {
      this.goToPage(this.currentPage - 1);
    }
  }

  // Navigate to next page
  nextPage(): void {
    if (this.currentPage < this.totalPages) {
      this.goToPage(this.currentPage + 1);
    }
  }

  // Check if page is current page
  isCurrentPage(page: number): boolean {
    return page === this.currentPage;
  }

  // Check if previous button should be disabled
  isPreviousDisabled(): boolean {
    return this.paginationFlags.previousPage === false;
  }

  // Check if next button should be disabled
  isNextDisabled(): boolean {
    return this.paginationFlags.nextPage === false;
  }

  // Handle image loading errors
  onImageError(event: any): void {
    event.target.src = '/assets/images/property/1.jpg';
  }

  // Get property image with fallback (optimized with caching)
  getPropertyImage(item: any): string {
    const itemId = item.id?.toString() || 'unknown';

    // Check cache first
    if (this.imageCache.has(itemId)) {
      return this.imageCache.get(itemId)!;
    }

    // The cover size, not the original. A results page draws this at roughly
    // 280 pixels wide and was loading the full gallery photograph for it.
    const imageUrl = this.mediaVariant(this.findImageUrl(item), 'cover');
    this.imageCache.set(itemId, imageUrl);
    return imageUrl;
  }

  private findImageUrl(item: any): string {
    // Check files array first
    if (item.files?.length > 0) {
      const firstFile = item.files.find((file: any) => file.absolutePath);
      if (firstFile?.absolutePath) {
        return firstFile.absolutePath;
      }
    }

    // Check other image fields
    const imageFields = [
      'image', 'imageUrl', 'thumbnail', 'photo', 'photoUrl',
      'mainImage', 'coverImage', 'propertyImage', 'imagePath',
      'imageSrc', 'imageLink', 'imageUri',
      'mainPhoto', 'coverPhoto', 'propertyPhoto',
      'imageBase64', 'imageData', 'imageContent'
    ];

    for (const field of imageFields) {
      const value = item[field];
      if (value?.trim()) {
        return value;
      }
    }

    // Return random fallback image
    return this.fallbackImages[Math.floor(Math.random() * this.fallbackImages.length)];
  }

  // Pre-cache images for better performance
  private preCacheImages(items: any[]): void {
    items.forEach(item => {
      this.getPropertyImage(item);
    });
  }

  // TrackBy functions for better ngFor performance
  trackByItemId: TrackByFunction<any> = (index: number, item: any) => item.id || index;

  trackByPageNumber: TrackByFunction<number> = (index: number, page: number) => page;

  // Opening a result used to have to stash the page number somewhere first.
  // The address bar already holds it, so there is nothing left to save.

  // Cleanup on component destroy
  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
    this.imageCache.clear();
  }

  featureData = [
    {
      icon: 'mdi mdi-cards-heart',
      title: 'Comfortable',
      desc: 'If the distribution of letters and words is random, the reader will not be distracted from making.'
    },
    {
      icon: 'mdi mdi-shield-sun',
      title: 'Extra Security',
      desc: 'If the distribution of letters and words is random, the reader will not be distracted from making.'
    },
    {
      icon: 'mdi mdi-star',
      title: 'Luxury',
      desc: 'If the distribution of letters and words is random, the reader will not be distracted from making.'
    },
    {
      icon: 'mdi mdi-currency-usd',
      title: 'Best Price',
      desc: 'If the distribution of letters and words is random, the reader will not be distracted from making.'
    },
    {
      icon: 'mdi mdi-map-marker',
      title: 'Strategic Location',
      desc: 'If the distribution of letters and words is random, the reader will not be distracted from making.'
    },
    {
      icon: 'mdi mdi-chart-arc',
      title: 'Efficient',
      desc: 'If the distribution of letters and words is random, the reader will not be distracted from making.'
    }
  ];
}
