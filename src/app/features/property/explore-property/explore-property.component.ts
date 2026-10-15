import { CommonModule } from '@angular/common';
import { AfterViewInit, Component, OnDestroy, OnInit, ViewChild, inject } from '@angular/core';
import { FormsModule, NgForm } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { NgSelectModule } from '@ng-select/ng-select';
import { Subject, of } from 'rxjs';
import { catchError, debounceTime, distinctUntilChanged, switchMap, takeUntil, tap } from 'rxjs/operators';
import { NavbarFullComponent } from '../../../components/navbar-full/navbar-full.component';
import { PlaceNamePipe, TranslatePipe } from '../../../shared/i18n/translate.pipe';
import { I18nService } from '../../../shared/i18n/i18n.service';
import { RequestModel } from '../../../shared/models/request.model';
import { DialogService } from '../../../shared/services/dialog.service';
import { LocationOption, MasterLocationService } from '../../../shared/services/master-location.service';
import { NearbyPlacesService, PlaceSuggestion, placeIcon, placeLabel } from '../../../shared/services/nearby-places.service';
import { FooterComponent } from '../../../shared/widgets/footer/footer.component';
import { PropertyService } from '../property.service';

/**
 * What the panel narrows on, named as the API names it.
 *
 * Every field is a column on the property or its address - this page searches
 * properties, not adverts, so nothing here reads an advert. Price and floor
 * area are not here: they are slider state, and only become filters once a
 * handle has moved off its end of the scale.
 */
interface PropertyFilters {
  Title?: string;

  Cities?: string[];
  StateOrProvince?: string;
  District?: string;

  PropertyType?: number;
  PropertyTypes?: number[];

  BedRooms?: number;
  BathRooms?: number;
  NoOfRoomsMin?: number;
  NoOfRoomsMax?: number;
  NoOfStories?: number;
  StoriesNoOrMore?: boolean;
  FloorLevel?: number;
  CarSpaces?: number;
  LandAreaMin?: number;
  LandAreaMax?: number;

  IsAirConditioned?: boolean;
  IsGarage?: boolean;
  HasStorageCage?: boolean;
  HasElevator?: boolean;
  Heater?: boolean;
  Dishwasher?: boolean;
  HeatedWater?: boolean;
  PetsAllowed?: boolean;
  Solar?: boolean;
  HasWater?: boolean;
  HasOnGridElectricity?: boolean;
  HasCoC?: boolean;
  HasSwimmingPool?: boolean;
  HasParkingSpace?: boolean;
  IsLandscaped?: boolean;
}

type AmenityKey =
  | 'IsAirConditioned' | 'IsGarage' | 'HasStorageCage' | 'HasElevator' | 'Heater' | 'Dishwasher'
  | 'HeatedWater' | 'PetsAllowed' | 'Solar' | 'HasWater' | 'HasOnGridElectricity' | 'HasCoC'
  | 'HasSwimmingPool' | 'HasParkingSpace' | 'IsLandscaped';

type NumberKey =
  | 'BedRooms' | 'BathRooms' | 'NoOfRoomsMin' | 'NoOfRoomsMax' | 'NoOfStories' | 'FloorLevel'
  | 'CarSpaces' | 'LandAreaMin' | 'LandAreaMax' | 'PropertyType';

type SectionKey = 'propertyType' | 'location' | 'utilities';

// Property types, grouped by what they can have. The same groups the advert
// panel uses to decide which controls make sense - stories on a plot of land,
// or a floor level on a house, are questions with no answer.
const RESIDENTIAL = [1, 2, 3, 8, 9, 10, 11];
const WITH_STOREYS = [1, 2, 3, 4, 5, 8, 9];
const WITH_FLOOR_LEVEL = [2, 3, 5, 11];
const LAND = [6, 7];
const WITH_GARAGE = [1, 4, 8, 9];
const WITH_STORAGE_CAGE = [2, 3, 4, 5, 11];
const WITH_GROUNDS = [1, 6, 7, 8, 9];
const BUILDINGS = [1, 2, 3, 4, 5, 8, 9, 10, 11];

/**
 * The price scale. Stepped rather than linear: the table runs from a 30,000 a
 * month room to a 178,000,000 villa, and a straight line across that leaves
 * every rent squeezed into the first pixel of the track.
 */
const PRICE_STEPS = [
  0, 10_000, 25_000, 50_000, 75_000, 100_000, 150_000, 250_000, 500_000,
  1_000_000, 2_500_000, 5_000_000, 10_000_000, 25_000_000, 50_000_000,
  100_000_000, 200_000_000
];

/** Floor area, in square feet - the unit SquareFeet is stored in. */
const AREA_STEPS = [0, 250, 500, 750, 1000, 1500, 2000, 2500, 3000, 4000, 5000, 7500, 10000];

@Component({
  selector: 'app-grid',
  standalone: true,
  imports: [CommonModule, FormsModule, NgSelectModule, RouterLink, NavbarFullComponent, FooterComponent, TranslatePipe, PlaceNamePipe],
  templateUrl: './explore-property.component.html',
  styleUrl: './explore-property.component.scss',
})
export class ExplorePropertyComponent implements OnInit, AfterViewInit, OnDestroy {
  private readonly locations = inject(MasterLocationService);
  private readonly nearbyPlaces = inject(NearbyPlacesService);
  private readonly propertyService = inject(PropertyService);
  private readonly dialogService = inject(DialogService);
  private readonly i18n = inject(I18nService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  private readonly destroy$ = new Subject<void>();

  @ViewChild('filterForm') private filterForm?: NgForm;

  properties: any[] = [];
  isLoading = false;

  filters: PropertyFilters = {};

  // ---------- the property types ----------

  /** The values are PropertyType on the server; the labels go through the dictionary. */
  readonly propertyTypeOptions = [
    { value: 1, key: 'search.typeHouse', icon: 'mdi-home' },
    { value: 2, key: 'search.typeApartment', icon: 'mdi-office-building' },
    { value: 3, key: 'search.typeApartmentUnit', icon: 'mdi-door' },
    { value: 4, key: 'search.typeCommercial', icon: 'mdi-store' },
    { value: 5, key: 'search.typeOfficeComplex', icon: 'mdi-domain' },
    { value: 6, key: 'search.typeLand', icon: 'mdi-forest' },
    { value: 7, key: 'search.typeCommercialLand', icon: 'mdi-map' },
    { value: 8, key: 'search.typeVilla', icon: 'mdi-home-modern' },
    { value: 9, key: 'search.typeBungalow', icon: 'mdi-home-floor-1' },
    { value: 10, key: 'search.typeRoom', icon: 'mdi-bed' },
    { value: 11, key: 'search.typeStudioApartment', icon: 'mdi-sofa' }
  ];

  readonly bedroomOptions = [1, 2, 3, 4, 5];
  readonly bathroomOptions = [1, 2, 3, 4];

  /**
   * The utilities and amenities, each with the types it applies to. The advert
   * panel's list, less nothing, plus the property columns it never offered
   * (pool, parking space, landscaping). Empty `types` means every type.
   */
  readonly amenities: { key: AmenityKey; label: string; types: number[] }[] = [
    { key: 'IsAirConditioned', label: 'amenity.airConditioned', types: BUILDINGS },
    { key: 'IsGarage', label: 'amenity.garage', types: WITH_GARAGE },
    { key: 'HasStorageCage', label: 'amenity.storageCage', types: WITH_STORAGE_CAGE },
    { key: 'HasElevator', label: 'amenity.elevator', types: WITH_STOREYS },
    { key: 'Heater', label: 'amenity.heater', types: RESIDENTIAL },
    { key: 'Dishwasher', label: 'amenity.dishwasher', types: RESIDENTIAL },
    { key: 'HeatedWater', label: 'amenity.heatedWater', types: RESIDENTIAL },
    { key: 'PetsAllowed', label: 'amenity.petsAllowed', types: RESIDENTIAL },
    { key: 'Solar', label: 'amenity.solar', types: BUILDINGS },
    { key: 'HasWater', label: 'amenity.hasWater', types: WITH_GROUNDS },
    { key: 'HasOnGridElectricity', label: 'amenity.onGridElectricity', types: WITH_GROUNDS },
    { key: 'HasCoC', label: 'amenity.cocAvailable', types: BUILDINGS },
    { key: 'HasSwimmingPool', label: 'amenity.swimmingPool', types: RESIDENTIAL },
    { key: 'HasParkingSpace', label: 'amenity.parkingSpace', types: BUILDINGS },
    { key: 'IsLandscaped', label: 'amenity.landscaped', types: WITH_GROUNDS }
  ];

  // ---------- sliders ----------
  //
  // The values are what is searched; the handles only show where they sit on
  // the scale. A value restored from a link that is not on a step is searched
  // as given, and only snaps to a step once its handle is moved.

  readonly priceSteps = PRICE_STEPS;
  readonly areaSteps = AREA_STEPS;

  priceMin: number | null = null;
  priceMax: number | null = null;
  areaMin: number | null = null;
  areaMax: number | null = null;

  // ---------- location ----------

  provinceList: LocationOption[] = [];
  districtList: LocationOption[] = [];
  cityList: LocationOption[] = [];

  provinceLoading = false;
  districtLoading = false;
  cityLoading = false;

  readonly cityInput$ = new Subject<string>();

  /** Whether the province and district pickers are showing. Off by default, as on the advert panel. */
  searchByProvinceOrDistrict = false;

  /** How many town chips fit before the row would wrap past the field. */
  readonly maxVisibleCityChips = 3;

  // ---------- around a place ----------

  readonly placeInput$ = new Subject<string>();
  placeSuggestions: PlaceSuggestion[] = [];
  placeLoading = false;
  selectedPlace: PlaceSuggestion | null = null;
  nearRadiusKm = 5;

  readonly placeIcon = placeIcon;
  readonly placeLabel = placeLabel;

  // ---------- the text box and its suggestions ----------

  /**
   * What is typed, settled. The text itself goes through, not a bare signal:
   * distinctUntilChanged on a signal sees every keystroke as the same nothing
   * and lets only the first through.
   */
  private readonly typed = new Subject<string>();

  suggestions: { label: string; place: string }[] = [];
  suggestionsOpen = false;
  activeSuggestion = -1;

  /** The address just taken from the list - its own search must not reopen the list. */
  private pickedText = '';

  sectionCollapsed: Record<SectionKey, boolean> = {
    propertyType: true,
    location: true,
    utilities: true
  };

  // ---------- paging ----------

  currentPage = 1;
  pageSize = 20;
  totalItems = 0;
  totalPages = 1;
  pages: number[] = [];
  paginationFlags: any = {};

  /** The filters behind the results on screen, so the count can say whether they are filtered. */
  resultsFiltered = false;

  /**
   * What the address bar was last known to say. The page both writes the URL
   * and reads it back; without this its own write would look like somebody
   * pressing back, and set off a second search.
   */
  private lastSyncedSearchUrl = '';

  readonly fallbackImages = Array.from({ length: 12 }, (_, i) => `/assets/images/property/${i + 1}.jpg`);

  ngOnInit(): void {
    this.watchTyping();
    this.watchTownInput();
    this.watchPlaceInput();
    this.loadProvinces();

    // The address bar is the search - every filter lands in the query string,
    // so a search survives a refresh, the back button and being sent to
    // somebody else. This is the only place that reads it: on the first load
    // and on every back and forward.
    this.route.queryParams
      .pipe(takeUntil(this.destroy$))
      .subscribe((params) => {
        if (this.serializeParams(params) === this.lastSyncedSearchUrl) {
          return;
        }

        this.applySearchFromQueryParams(params);
        this.getPropertiesList();
      });
  }

  ngAfterViewInit(): void {
    // The URL follows the panel as it is filled in, not only when a search
    // runs - so picking three towns and then opening a result does not lose
    // the towns.
    this.filterForm?.valueChanges
      ?.pipe(debounceTime(300), takeUntil(this.destroy$))
      .subscribe(() => this.syncSearchToUrl());
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  // ==================== the text box ====================

  private watchTyping(): void {
    const settled = this.typed.pipe(debounceTime(300), distinctUntilChanged(), takeUntil(this.destroy$));

    settled.subscribe(() => {
      this.currentPage = 1;
      this.getPropertiesList();
    });

    // The suggestions are the same search, a few rows of it - the server keeps
    // these answers cached. switchMap drops an answer that arrives after newer
    // typing.
    settled
      .pipe(switchMap((text) => text.length < 2 || text === this.pickedText
        ? of(null)
        : this.propertyService.getProperties({
            Filters: { Title: text },
            Paging: { PageNo: 1, PageSize: 8 },
            Sorting: []
          } as RequestModel).pipe(catchError(() => of(null)))))
      .subscribe((data) => {
        if (!data) {
          this.suggestions = [];
          this.suggestionsOpen = false;
          return;
        }

        const rows = data?.responseBody?.content?.entities || [];
        const seen = new Set<string>();

        this.suggestions = rows
          .map((item: any) => ({
            label: String(item?.name || item?.addressName || this.getLocation(item) || '').trim(),
            place: [item?.cityName || item?.city, item?.district].filter(Boolean).join(', ')
          }))
          .filter((s: { label: string }) => s.label && !seen.has(s.label.toLowerCase()) && !!seen.add(s.label.toLowerCase()));
        this.activeSuggestion = -1;
        this.suggestionsOpen = this.suggestions.length > 0 && document.activeElement?.id === 'searchname';
      });
  }

  onTitleChanged(): void {
    this.typed.next(String(this.filters.Title || '').trim());
  }

  /** Takes an address from the list: into the box, and searched for. */
  pickSuggestion(index: number): void {
    const chosen = this.suggestions[index];

    if (!chosen) {
      return;
    }

    this.filters.Title = chosen.label;
    this.pickedText = chosen.label;
    this.suggestionsOpen = false;
    this.typed.next(chosen.label);
  }

  onSearchKeydown(event: KeyboardEvent): void {
    if (!this.suggestionsOpen || !this.suggestions.length) {
      return;
    }

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      this.activeSuggestion = (this.activeSuggestion + step + this.suggestions.length) % this.suggestions.length;
    } else if (event.key === 'Enter' && this.activeSuggestion >= 0) {
      event.preventDefault();
      this.pickSuggestion(this.activeSuggestion);
    } else if (event.key === 'Escape') {
      this.suggestionsOpen = false;
    }
  }

  /** After the click on a suggestion has landed, not before. */
  closeSuggestions(): void {
    setTimeout(() => (this.suggestionsOpen = false), 150);
  }

  // ==================== sections ====================

  toggleSection(section: SectionKey): void {
    this.sectionCollapsed[section] = !this.sectionCollapsed[section];
  }

  isSectionCollapsed(section: SectionKey): boolean {
    return this.sectionCollapsed[section];
  }

  // ==================== property type ====================

  /** One type, or a category of several from a link. Picking a card narrows a category down to it. */
  selectPropertyType(value?: number): void {
    if (!value) {
      if (this.filters.PropertyType === undefined && !this.filters.PropertyTypes?.length) {
        return;
      }

      delete this.filters.PropertyType;
      delete this.filters.PropertyTypes;
    } else if (this.filters.PropertyTypes?.length) {
      delete this.filters.PropertyTypes;
      this.filters.PropertyType = value;
    } else if (this.filters.PropertyType === value) {
      // The selected card again deselects it.
      delete this.filters.PropertyType;
    } else {
      this.filters.PropertyType = value;
    }

    this.dropHiddenFilters();
    this.applyFilters();
  }

  isPropertyTypeSelected(value: number): boolean {
    if (this.filters.PropertyTypes?.length) {
      return this.filters.PropertyTypes.includes(value);
    }

    return this.filters.PropertyType === value;
  }

  /** The types being searched for - none when any type will do. */
  private selectedTypes(): number[] {
    if (this.filters.PropertyTypes?.length) {
      return this.filters.PropertyTypes;
    }

    return this.filters.PropertyType ? [this.filters.PropertyType] : [];
  }

  /**
   * Whether a control applies to the types chosen.
   *
   * With no type chosen everything is offered. The advert panel hides bedrooms
   * until a type is picked; here they are the commonest thing asked, so they
   * are offered from the start and only withdrawn for a type that cannot have
   * them.
   */
  appliesTo(types: number[]): boolean {
    const selected = this.selectedTypes();
    return selected.length === 0 || selected.some((t) => types.includes(t));
  }

  showRooms(): boolean { return this.appliesTo(RESIDENTIAL); }
  showStoreys(): boolean { return this.appliesTo(WITH_STOREYS); }
  showFloorLevel(): boolean { return this.appliesTo(WITH_FLOOR_LEVEL); }
  showFloorArea(): boolean { return this.appliesTo(BUILDINGS); }
  showLandArea(): boolean { return this.appliesTo([...LAND, 1, 4, 8, 9]); }

  get visibleAmenities() {
    return this.amenities.filter((a) => this.appliesTo(a.types));
  }

  /**
   * A control that has just been withdrawn takes its value with it. Left set,
   * it would go on narrowing every search with nothing on screen to say why.
   */
  private dropHiddenFilters(): void {
    if (!this.showRooms()) {
      delete this.filters.BedRooms;
      delete this.filters.BathRooms;
      delete this.filters.NoOfRoomsMin;
      delete this.filters.NoOfRoomsMax;
    }

    if (!this.showStoreys()) {
      delete this.filters.NoOfStories;
      delete this.filters.StoriesNoOrMore;
    }

    if (!this.showFloorLevel()) {
      delete this.filters.FloorLevel;
    }

    if (!this.showFloorArea()) {
      this.areaMin = null;
      this.areaMax = null;
    }

    if (!this.showLandArea()) {
      delete this.filters.LandAreaMin;
      delete this.filters.LandAreaMax;
    }

    for (const amenity of this.amenities) {
      if (!this.appliesTo(amenity.types)) {
        delete this.filters[amenity.key];
      }
    }
  }

  // ==================== location ====================

  private loadProvinces(): void {
    this.provinceLoading = true;

    this.locations.getProvinces().subscribe({
      next: (list) => {
        this.provinceList = list;
        this.provinceLoading = false;
      },
      error: () => (this.provinceLoading = false)
    });
  }

  private loadDistricts(province: string): void {
    this.districtLoading = true;

    this.locations.searchDistricts(province).subscribe({
      next: (list) => {
        this.districtList = list;
        this.districtLoading = false;
      },
      error: () => (this.districtLoading = false)
    });
  }

  /** Towns by name alone - several towns may sit in different provinces. */
  private watchTownInput(): void {
    this.cityInput$
      .pipe(
        debounceTime(300),
        tap(() => (this.cityLoading = true)),
        // ng-select pushes null through the typeahead when it wipes the search
        // box after a pick.
        switchMap((term: string | null) => this.locations.searchCitiesByName(term ?? '').pipe(catchError(() => of([])))),
        takeUntil(this.destroy$)
      )
      .subscribe((list) => {
        this.cityList = list;
        this.cityLoading = false;
      });
  }

  onCitySearch(event: { term?: string }): void {
    this.cityInput$.next(event?.term || '');
  }

  onCityFocus(): void {
    // Opens with something in it - an autocomplete that is blank until the
    // first keystroke reads as broken.
    this.cityInput$.next('');
  }

  get visibleCityChips(): string[] {
    return (this.filters.Cities ?? []).slice(0, this.maxVisibleCityChips);
  }

  get hiddenCityChipCount(): number {
    return Math.max(0, (this.filters.Cities ?? []).length - this.maxVisibleCityChips);
  }

  removeCity(city: string): void {
    this.filters.Cities = (this.filters.Cities ?? []).filter((c) => c !== city);
  }

  clearCities(): void {
    this.filters.Cities = [];
  }

  onSearchByProvinceOrDistrictChange(): void {
    if (!this.searchByProvinceOrDistrict) {
      // Hidden means not applied.
      delete this.filters.StateOrProvince;
      delete this.filters.District;
      this.districtList = [];
    }
  }

  onProvinceChange(): void {
    // A district from the last province would silently match nothing. The
    // towns are left alone: they are not children of this picker.
    delete this.filters.District;
    this.districtList = [];

    if (this.filters.StateOrProvince) {
      this.loadDistricts(this.filters.StateOrProvince);
    }
  }

  // ==================== around a place ====================

  private watchPlaceInput(): void {
    this.placeInput$
      .pipe(
        debounceTime(250),
        distinctUntilChanged(),
        switchMap((term) => {
          this.placeLoading = true;
          return this.nearbyPlaces.suggest(term, 12);
        }),
        takeUntil(this.destroy$)
      )
      .subscribe((matches) => {
        this.placeSuggestions = matches;
        this.placeLoading = false;
      });
  }

  onPlaceSelected(place: PlaceSuggestion | null): void {
    this.selectedPlace = place || null;
    this.applyFilters();
  }

  clearPlace(): void {
    this.selectedPlace = null;
    this.applyFilters();
  }

  // ==================== price and floor area ====================

  /** Where a value sits on a stepped scale: the nearest step. */
  stepIndex(steps: number[], value: number | null, fallback: number): number {
    if (value === null || !Number.isFinite(value)) {
      return fallback;
    }

    let best = 0;
    for (let i = 1; i < steps.length; i++) {
      if (Math.abs(steps[i] - value) < Math.abs(steps[best] - value)) {
        best = i;
      }
    }
    return best;
  }

  /** The lower handle at the bottom of its scale is no floor at all. */
  onPriceMinInput(index: number): void {
    const maxIndex = this.stepIndex(PRICE_STEPS, this.priceMax, PRICE_STEPS.length - 1);
    const i = Math.min(index, maxIndex);
    this.priceMin = i <= 0 ? null : PRICE_STEPS[i];
  }

  /** The upper handle at the top of its scale is no ceiling - "200,000,000+". */
  onPriceMaxInput(index: number): void {
    const minIndex = this.stepIndex(PRICE_STEPS, this.priceMin, 0);
    const i = Math.max(index, minIndex);
    this.priceMax = i >= PRICE_STEPS.length - 1 ? null : PRICE_STEPS[i];
  }

  onAreaMinInput(index: number): void {
    const maxIndex = this.stepIndex(AREA_STEPS, this.areaMax, AREA_STEPS.length - 1);
    const i = Math.min(index, maxIndex);
    this.areaMin = i <= 0 ? null : AREA_STEPS[i];
  }

  onAreaMaxInput(index: number): void {
    const minIndex = this.stepIndex(AREA_STEPS, this.areaMin, 0);
    const i = Math.max(index, minIndex);
    this.areaMax = i >= AREA_STEPS.length - 1 ? null : AREA_STEPS[i];
  }

  /** The highlighted stretch of a track, as left/right percentages. */
  trackLeft(steps: number[], min: number | null): number {
    return (this.stepIndex(steps, min, 0) / (steps.length - 1)) * 100;
  }

  trackRight(steps: number[], max: number | null): number {
    return 100 - (this.stepIndex(steps, max, steps.length - 1) / (steps.length - 1)) * 100;
  }

  priceLabel(value: number | null, isMax: boolean): string {
    if (value === null) {
      return isMax
        ? this.formatLkr(PRICE_STEPS[PRICE_STEPS.length - 1]) + '+'
        : this.formatLkr(0);
    }

    return this.formatLkr(value);
  }

  areaLabel(value: number | null, isMax: boolean): string {
    const shown = value === null
      ? (isMax ? AREA_STEPS[AREA_STEPS.length - 1] : 0)
      : value;
    const text = this.i18n.t('search.sqft', { n: shown.toLocaleString('en-LK') });

    return value === null && isMax ? text + '+' : text;
  }

  formatLkr(value: number): string {
    const safe = Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
    return safe.toLocaleString('en-LK') + ' LKR';
  }

  // ==================== the search ====================

  applyFilters(): void {
    this.currentPage = 1;
    this.getPropertiesList();
  }

  /** Whether anything is narrowing the results - offered a Clear button only then. */
  hasActiveFilters(): boolean {
    return Object.keys(this.buildFilters()).length > 0;
  }

  /**
   * Empties the panel and searches again, the address bar included: the
   * search writes the URL, so a cleared panel leaves a clean
   * /property/explore behind it.
   */
  clearAllFilters(): void {
    this.filters = {};
    this.searchByProvinceOrDistrict = false;
    this.districtList = [];
    this.selectedPlace = null;
    this.nearRadiusKm = 5;
    this.priceMin = this.priceMax = this.areaMin = this.areaMax = null;
    this.pickedText = '';
    this.suggestions = [];
    this.suggestionsOpen = false;

    this.applyFilters();
  }

  getPropertiesList(): void {
    this.isLoading = true;

    const filters = this.buildFilters();

    const searchQuery: RequestModel = {
      Filters: filters,
      Paging: {
        PageNo: this.currentPage,
        PageSize: this.pageSize
      },
      Sorting: [{ ColumnName: 'price', SortOrder: 'asc' }]
    };

    // The address bar follows the search on every route into it - the panel,
    // the type cards, the pager.
    this.syncSearchToUrl();

    this.propertyService.getProperties(searchQuery)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (data) => {
          const entities = data?.responseBody?.content?.entities || [];
          this.properties = entities.map((item: any, index: number) => ({
            ...item,
            displayImage: this.resolvePropertyImage(item, index),
          }));
          this.resultsFiltered = Object.keys(filters).length > 0;
          this.updatePaginationData(data);
          this.generatePageNumbers();
          this.isLoading = false;
        },
        error: (err) => {
          this.isLoading = false;
          console.error('Error fetching properties:', err);
          this.dialogService.error(this.i18n.t('search.fetchError'));
        },
      });
  }

  /**
   * What goes to the server: only what is set.
   *
   * Blank values are left out rather than sent empty, and a flag only when it
   * is ticked - an unticked box means "I do not mind", not "must not have one".
   */
  private buildFilters(): Record<string, unknown> {
    const f = this.filters;
    const out: Record<string, unknown> = {};

    const text = (value: unknown) => String(value ?? '').trim();
    const num = (value: unknown) => {
      if (value === null || value === undefined || value === '') {
        return undefined;
      }
      const n = Number(value);
      return Number.isFinite(n) ? n : undefined;
    };

    if (text(f.Title)) { out['Title'] = text(f.Title); }

    const cities = (f.Cities ?? []).map(text).filter((c) => c.length > 0);
    if (cities.length) { out['Cities'] = cities; }

    if (this.searchByProvinceOrDistrict) {
      if (text(f.StateOrProvince)) { out['StateOrProvince'] = text(f.StateOrProvince); }
      if (text(f.District)) { out['District'] = text(f.District); }
    }

    if (f.PropertyTypes?.length) {
      out['PropertyTypes'] = [...f.PropertyTypes];
    } else if (f.PropertyType) {
      out['PropertyType'] = f.PropertyType;
    }

    if (this.selectedPlace) {
      out['NearPlaceId'] = this.selectedPlace.id;
      out['NearLatitude'] = this.selectedPlace.latitude;
      out['NearLongitude'] = this.selectedPlace.longitude;
      out['NearRadiusKm'] = Number(this.nearRadiusKm);
    }

    if (this.priceMin !== null) { out['PriceMin'] = this.priceMin; }
    if (this.priceMax !== null) { out['PriceMax'] = this.priceMax; }

    if (this.showFloorArea()) {
      if (this.areaMin !== null) { out['AreaMin'] = this.areaMin; }
      if (this.areaMax !== null) { out['AreaMax'] = this.areaMax; }
    }

    const numbers: NumberKey[] = [
      'BedRooms', 'BathRooms', 'NoOfRoomsMin', 'NoOfRoomsMax', 'NoOfStories',
      'FloorLevel', 'CarSpaces', 'LandAreaMin', 'LandAreaMax'
    ];

    for (const key of numbers) {
      const value = num(f[key]);
      if (value !== undefined && value >= 0) {
        out[key] = value;
      }
    }

    if (out['NoOfStories'] !== undefined && f.StoriesNoOrMore) {
      out['StoriesNoOrMore'] = true;
    }

    for (const amenity of this.amenities) {
      if (f[amenity.key] === true) {
        out[amenity.key] = true;
      }
    }

    return out;
  }

  // ==================== the address bar ====================

  /** The current search as query parameters - only what is set, so a fresh search is a bare /property/explore. */
  private buildSearchQueryParams(): Record<string, string | string[]> {
    const params: Record<string, string | string[]> = {};

    for (const [key, value] of Object.entries(this.buildFilters())) {
      if (key.startsWith('Near')) {
        continue;
      }

      // Repeated keys rather than one joined value: a town with a comma in its
      // name would quietly split into two otherwise.
      params[key] = Array.isArray(value) ? value.map(String) : String(value);
    }

    // The place travels with its name, so a restored link can draw the box
    // without asking the places service to resolve an id first.
    if (this.selectedPlace) {
      params['NearPlaceId'] = String(this.selectedPlace.id);
      params['NearPlaceName'] = this.selectedPlace.name;
      params['NearLatitude'] = String(this.selectedPlace.latitude);
      params['NearLongitude'] = String(this.selectedPlace.longitude);
      params['NearRadiusKm'] = String(this.nearRadiusKm);
    }

    if (this.currentPage > 1) {
      params['page'] = String(this.currentPage);
    }

    return params;
  }

  /**
   * Writes the search into the address bar, in place: every tweak of a filter
   * is not somewhere to come back to, and one history entry per keystroke
   * would make leaving the page take fifteen presses of back.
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

  /**
   * Rebuilds the panel from the address bar - a pasted link, a bookmark and
   * the back button all arrive at the same place. Everything is validated
   * rather than cast: the values come from a URL anyone can edit.
   */
  private applySearchFromQueryParams(params: Record<string, unknown>): void {
    const get = (...keys: string[]) => keys.map((k) => params[k]).find((v) => v !== undefined && v !== null && v !== '');
    const str = (...keys: string[]) => {
      const v = get(...keys);
      const s = String(Array.isArray(v) ? v[0] : v ?? '').trim();
      return s || undefined;
    };
    const num = (...keys: string[]) => {
      const s = str(...keys);
      const n = s === undefined ? NaN : Number(s);
      return Number.isFinite(n) && n >= 0 ? n : undefined;
    };
    const flag = (...keys: string[]) => {
      const s = str(...keys)?.toLowerCase();
      return s === 'true' || s === '1' ? true : undefined;
    };
    const list = (...keys: string[]) => {
      const v = get(...keys);
      const raw = Array.isArray(v) ? v : v === undefined ? [] : [v];
      return Array.from(new Set(raw.map((x) => String(x ?? '').trim()).filter((x) => x.length > 0)));
    };

    const filters: PropertyFilters = {};

    filters.Title = str('Title', 'title');

    // A link from before the multi-select carries one City.
    const cities = list('Cities', 'cities');
    const single = str('City', 'city');
    filters.Cities = cities.length ? cities : single ? [single] : [];

    filters.StateOrProvince = str('StateOrProvince', 'Province', 'province');
    filters.District = str('District', 'district');

    const validType = (n: number) => Number.isInteger(n) && n >= 1 && n <= 11;
    const types = list('PropertyTypes', 'propertyTypes').map(Number).filter(validType);
    const type = num('PropertyType', 'propertyType');

    if (types.length > 1) {
      filters.PropertyTypes = types;
    } else if (types.length === 1) {
      filters.PropertyType = types[0];
    } else if (type !== undefined && validType(type)) {
      filters.PropertyType = type;
    }

    const numbers: NumberKey[] = [
      'BedRooms', 'BathRooms', 'NoOfRoomsMin', 'NoOfRoomsMax', 'NoOfStories',
      'FloorLevel', 'CarSpaces', 'LandAreaMin', 'LandAreaMax'
    ];

    for (const key of numbers) {
      const value = num(key);
      if (value !== undefined) {
        (filters as any)[key] = value;
      }
    }

    filters.StoriesNoOrMore = flag('StoriesNoOrMore');

    for (const amenity of this.amenities) {
      filters[amenity.key] = flag(amenity.key);
    }

    this.filters = filters;

    this.priceMin = num('PriceMin') ?? null;
    this.priceMax = num('PriceMax') ?? null;
    this.areaMin = num('AreaMin') ?? null;
    this.areaMax = num('AreaMax') ?? null;

    // The pair is shown when it holds something, so a restored search never
    // filters by a province with nothing on screen accounting for it.
    this.searchByProvinceOrDistrict = !!(filters.StateOrProvince || filters.District);
    this.districtList = [];
    if (filters.StateOrProvince) {
      this.loadDistricts(filters.StateOrProvince);
    }

    this.applyPlaceFromQueryParams(params);

    const page = Number(str('page'));
    this.currentPage = Number.isInteger(page) && page > 0 ? page : 1;

    // Text from the URL is a search, not something being typed - no list.
    this.pickedText = filters.Title ?? '';

    // A section holding a restored filter is opened, so what narrows the
    // results is on screen rather than folded away.
    this.sectionCollapsed = {
      propertyType: !this.selectedTypes().length,
      location: !(filters.Cities?.length || this.searchByProvinceOrDistrict),
      utilities: !this.amenities.some((a) => filters[a.key])
    };

    this.lastSyncedSearchUrl = this.serializeParams(params);
  }

  private applyPlaceFromQueryParams(params: Record<string, unknown>): void {
    const id = Number(params['NearPlaceId']);
    const latitude = Number(params['NearLatitude']);
    const longitude = Number(params['NearLongitude']);

    if (!params['NearPlaceId'] || !Number.isFinite(id) || !Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      this.selectedPlace = null;
      return;
    }

    const radius = Number(params['NearRadiusKm']);
    this.nearRadiusKm = Number.isFinite(radius) && radius >= 1 && radius <= 25 ? radius : 5;

    this.selectedPlace = {
      id,
      name: String(params['NearPlaceName'] ?? '').trim() || this.i18n.t('search.selectedPlace'),
      placeType: '',
      cityName: null,
      district: null,
      latitude,
      longitude
    };
  }

  // ==================== results ====================

  /** The location line on a card, from whichever parts the address carries. */
  getLocation(item: any): string {
    return [item?.unit, item?.street, item?.cityName || item?.city, item?.district, item?.stateOrProvince]
      .map((part: any) => String(part || '').trim())
      .filter(Boolean)
      .join(', ');
  }

  private updatePaginationData(data: any): void {
    const pagination = data?.responseBody?.content?.pagination;

    if (pagination) {
      this.currentPage = pagination.pageNo || this.currentPage;
      this.totalPages = Math.max(1, pagination.pageCount || 1);
      this.totalItems = pagination.totalRowCount ?? this.properties.length;
      this.paginationFlags = {
        previousPage: pagination.previousPage,
        nextPage: pagination.nextPage,
      };
      return;
    }

    this.totalItems = data?.responseBody?.content?.totalElements || this.properties.length;
    this.totalPages = Math.max(1, data?.responseBody?.content?.totalPages || 1);
    this.paginationFlags = {
      previousPage: this.currentPage > 1,
      nextPage: this.currentPage < this.totalPages,
    };
  }

  generatePageNumbers(): void {
    this.pages = [];
    const maxVisiblePages = 5;
    let startPage = Math.max(1, this.currentPage - Math.floor(maxVisiblePages / 2));
    const endPage = Math.min(this.totalPages, startPage + maxVisiblePages - 1);

    if (endPage - startPage + 1 < maxVisiblePages) {
      startPage = Math.max(1, endPage - maxVisiblePages + 1);
    }

    for (let i = startPage; i <= endPage; i++) {
      this.pages.push(i);
    }
  }

  goToPage(page: number): void {
    if (this.isLoading || page < 1 || page > this.totalPages || page === this.currentPage) {
      return;
    }

    this.currentPage = page;
    this.getPropertiesList();
  }

  previousPage(): void {
    if (this.currentPage > 1) {
      this.goToPage(this.currentPage - 1);
    }
  }

  nextPage(): void {
    if (this.currentPage < this.totalPages) {
      this.goToPage(this.currentPage + 1);
    }
  }

  isCurrentPage(page: number): boolean {
    return page === this.currentPage;
  }

  isPreviousDisabled(): boolean {
    return this.isLoading || this.paginationFlags.previousPage === false || this.currentPage <= 1;
  }

  isNextDisabled(): boolean {
    return this.isLoading || this.paginationFlags.nextPage === false || this.currentPage >= this.totalPages;
  }

  private resolvePropertyImage(item: any, index: number): string {
    const fromFile = item?.files?.find((f: any) => f?.absolutePath)?.absolutePath;
    if (fromFile) {
      return fromFile;
    }

    const fromFields = item?.image || item?.coverImage || item?.imageUrl;
    if (fromFields) {
      return fromFields;
    }

    const id = Number(item?.id);
    const fallbackIndex = Number.isFinite(id) && id > 0 ? id % this.fallbackImages.length : index % this.fallbackImages.length;
    return this.fallbackImages[fallbackIndex];
  }

  getPropertyName(item: any): string {
    return item?.name || item?.title || item?.address || this.i18n.t('search.propertyFallbackName');
  }

  getDisplayPrice(item: any): string {
    const value = item?.value || item?.price;
    if (!value) {
      return this.i18n.t('search.contactForPrice');
    }

    const parsed = Number(String(value).replace(/,/g, ''));
    return Number.isFinite(parsed)
      ? this.i18n.t('search.priceAmount', { amount: parsed.toLocaleString('en-US') })
      : String(value);
  }

  trackByItemId(index: number, item: any): number {
    return item?.id || index;
  }

  trackByPageNumber(index: number, page: number): number {
    return page;
  }
}
