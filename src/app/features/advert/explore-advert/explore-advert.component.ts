import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef, TrackByFunction } from '@angular/core';
import { NgSelectModule } from '@ng-select/ng-select';
import { FooterComponent } from '../../../shared/widgets/footer/footer.component';
import { RequestModel } from '../../../shared/models/request.model';
import { NavbarFullComponent } from '../../../components/navbar-full/navbar-full.component';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { PropertySearchRequest } from '../../property/extensions/property.search.request';
import { AdvertService } from '../advert.service';
import { Subject, takeUntil, finalize, of } from 'rxjs';
import { debounceTime, switchMap, tap, catchError } from 'rxjs/operators';
import { MasterLocationService } from '../../../shared/services/master-location.service';
import { AuthLoginService } from '../../auth/auth.service';
import { UserService } from '../../user-profile/user.service';
import { PlaceLinePipe, TranslatePipe } from '../../../shared/i18n/translate.pipe';
import { I18nService } from '../../../shared/i18n/i18n.service';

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
  Province?: string;
  District?: string;
  City?: string;
  WithinArea?: number;
  Title?: string;
  PropertyType?: number;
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
}

@Component({
  selector: 'app-grid',
  standalone: true,
  imports: [CommonModule, NgSelectModule, FooterComponent, RouterLink, NavbarFullComponent, FormsModule, PlaceLinePipe, TranslatePipe],
  templateUrl: './explore-advert.component.html',
  styleUrl: './explore-advert.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AdvertComponent implements OnInit, OnDestroy {
  adverts: any[] = [];
  maxPrice: any;
  minPrice: any;
  property: any;

  filters: Filters = {};
  selectedListingMode: ListingMode = 'all';
  readonly rentalPriceMinLimit = 1000;
  readonly rentalPriceMaxLimit = 1000000;
  readonly sellingPriceMinLimit = 100000;
  readonly sellingPriceMaxLimit = 50000000;
  readonly areaRangeMinLimit = 0;
  readonly areaRangeMaxLimit = 50;
  priceRangeMin = this.sellingPriceMinLimit;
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
    { label: 'Bunglow', value: 9 },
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
    private advertService: AdvertService,
    private authService: AuthLoginService,
    private userService: UserService,
    private masterLocationService: MasterLocationService,
    private i18n: I18nService,
    private route: ActivatedRoute,
    private router: Router,
    private cdr: ChangeDetectorRef
  ) { }

  ngOnInit(): void {
    this.syncPriceRangeWithListingMode();
    this.applySavedSearchDraft();
    this.syncAreaRangeWithFilters();
    this.setLoadingState(true);
    this.restorePreviousPage();
    this.route.queryParams
      .pipe(takeUntil(this.destroy$))
      .subscribe(params => {
        const hasCategorySelection = this.applyCategoryFromQueryParam(params['category']);
        if (hasCategorySelection) {
          this.currentPage = 1;
        }

        this.getAdvertsList();
      });

    this.initLocationStreams();
  }

  private applyCategoryFromQueryParam(categoryParam: unknown): boolean {
    if (categoryParam === null || categoryParam === undefined || String(categoryParam).trim() === '') {
      return false;
    }

    const normalized = String(categoryParam).trim().toLowerCase();
    const numericType = Number(normalized);

    if (Number.isFinite(numericType) && numericType >= 1 && numericType <= 5) {
      this.filters.PropertyType = numericType;
      return true;
    }

    const lookup: Record<string, number> = {
      residential: 1,
      land: 2,
      commercial: 3,
      commertial: 3,
      industrial: 4,
      investment: 5
    };

    const mapped = lookup[normalized];
    if (mapped) {
      this.filters.PropertyType = mapped;
      return true;
    }

    return false;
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

    this.selectedListingMode = normalized.mode;
    this.filters = this.normalizeSavedSearchFilters(normalized.filters) as Filters;
    this.applySavedRentalDurationDraft();
    this.priceRangeMin = Number.isFinite(this.toNullableNumber(this.filters.minPrice) ?? NaN)
      ? this.clampPriceToListingRange(this.toNullableNumber(this.filters.minPrice) ?? this.priceRangeMin)
      : this.priceRangeMin;
    this.priceRangeMax = Number.isFinite(this.toNullableNumber(this.filters.maxPrice) ?? NaN)
      ? this.clampPriceToListingRange(this.toNullableNumber(this.filters.maxPrice) ?? this.priceRangeMax)
      : this.priceRangeMax;
    this.persistActiveSavedSearchSelection(normalized);
    localStorage.removeItem(this.savedSearchDraftStorageKey);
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
        switchMap((term: string) =>
          this.masterLocationService.searchCities(this.filters.Province || '', this.filters.District || '', term)
        ),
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
    this.filters.District = undefined;
    this.filters.City = undefined;
    this.districtList = [];
    this.cityList = [];
    if (this.filters.Province) {
      this.loadDistricts(this.filters.Province);
    }
  }

  onDistrictChange(): void {
    this.filters.City = undefined;
    this.cityList = [];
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
    if (this.filters.Province && this.filters.District) {
      this.cityLoading = true;
      this.masterLocationService.searchCities(this.filters.Province, this.filters.District, '').subscribe(cities => {
        this.cityList = cities;
        this.cityLoading = false;
        this.cdr.markForCheck();
      });
    }
  }

  getAdvertsList(search?: PropertySearchRequest): void {
    this.setLoadingState(true);

    this.applyListingModeToFilters();

    const searchQuery: RequestModel = {
      Filters: this.filters,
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
    const normalized = this.clampPriceToListingRange(value);
    if (this.isRentalOnlyMode()) {
      this.priceRangeMin = normalized;
      this.priceRangeMax = normalized;
    } else {
      this.priceRangeMin = Math.min(normalized, this.priceRangeMax);
    }
    this.updatePriceFilters();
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

  getPriceRangeMinLimit(): number {
    return this.isRentalListingMode() ? this.rentalPriceMinLimit : this.sellingPriceMinLimit;
  }

  getPriceRangeMaxLimit(): number {
    return this.isRentalListingMode() ? this.rentalPriceMaxLimit : this.sellingPriceMaxLimit;
  }

  getPriceRangeHeading(): string {
    // Built here rather than in the template because it depends on the listing
    // mode, so it has to go through the dictionary by hand - a template pipe
    // cannot reach a string assembled in code.
    return this.isRentalListingMode()
      ? this.i18n.t('advert.rentPriceRange')
      : this.i18n.t('advert.sellingPriceRange');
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
    delete this.filters.AdvertType;
    delete this.filters.IsAuction;
    delete (this.filters as any).availableBefore;
    delete (this.filters as any).hasCoC;
    delete (this.filters as any).minRentalDuration;

    (this.filters as any).isAirConditioned = this.toBoolean(this.filters.IsAirConditioned);
    (this.filters as any).isGarage = this.toBoolean(this.filters.IsGarage);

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
    this.copyNumberFilter(filters, 'WithinArea', this.filters.WithinArea);
    this.copyStringFilter(filters, 'Title', this.filters.Title);
    this.copyNumberFilter(filters, 'PropertyType', this.filters.PropertyType);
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
      if (this.filters.PropertyType === undefined) {
        return;
      }
      delete this.filters.PropertyType;
      this.applyFilters();
      return;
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

  isPropertyTypeSelected(value: number): boolean {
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

  private normalizeSavedSearchFilters(filters: unknown): Record<string, unknown> {
    if (!filters || typeof filters !== 'object' || Array.isArray(filters)) {
      return {};
    }

    const source = filters as Record<string, unknown>;
    const normalized: Record<string, unknown> = {
      Province: this.toOptionalString(source['Province'] ?? source['province']),
      District: this.toOptionalString(source['District'] ?? source['district']),
      City: this.toOptionalString(source['City'] ?? source['city']),
      WithinArea: this.toOptionalNumber(source['WithinArea'] ?? source['withinArea']),
      Title: this.toOptionalString(source['Title'] ?? source['title']),
      PropertyType: this.toOptionalNumber(source['PropertyType'] ?? source['propertyType']),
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
    this.filters.minPrice = this.priceRangeMin;
    this.filters.MinimumValue = this.priceRangeMin;

    // Undefined rather than the ceiling, so "50,000,000+" really is open ended.
    const max = this.isPriceMaxUnbounded() ? undefined : this.priceRangeMax;

    this.filters.maxPrice = max;
    this.filters.MaximumValue = max;
  }

  private handleApiResponse(data: any): void {
    const entities = data?.responseBody?.content?.entities || [];
    this.adverts = entities.map((item: any) => {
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
      };
    });

    this.updatePaginationData(data);
    this.generatePageNumbers();
    this.preCacheImages(entities);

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
      return computed;
    }

    return fallbackRange || computed;
  }

  getCreatorInfo(item: any): { name: string; role: string; image: string; contact: string; badge: string; initials: string } {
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

    const role = this.firstNonEmptyString(
      creator?.title,
      creator?.Title,
      creator?.role,
      creator?.Role,
      creator?.position,
      creator?.Position,
      creator?.domainName,
      creator?.DomainName,
      item?.createdByRole,
      item?.CreatedByRole,
      creator?.agent ? 'Real Estate Agent' : '',
      'Property Owner'
    );

    const image = this.firstNonEmptyString(
      creator?.profileImageRelative,
      creator?.ProfileImageRelative,
      creator?.profileImage,
      creator?.ProfileImage,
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

    const contact = this.firstNonEmptyString(
      creator?.email,
      creator?.Email,
      item?.createdByEmail,
      item?.CreatedByEmail,
      creator?.userName,
      creator?.username,
      item?.createdByUserName,
      item?.CreatedByUserName,
      'Contact details available in listing'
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
      image,
      contact,
      badge,
      initials: this.buildCreatorInitials(fullName),
    };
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

  /** Whether this listing carries an agency's branding at all. */
  hasAgencyBrand(item: any): boolean {
    return this.getAgencyColour(item).length > 0;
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

    const imageUrl = this.findImageUrl(item);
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

  // Save current page before navigating to details
  saveCurrentPageBeforeNavigation(): void {
    localStorage.setItem('advertPreviousPage', this.currentPage.toString());
  }

  // Restore previous page from localStorage
  restorePreviousPage(): void {
    const savedPage = localStorage.getItem('advertPreviousPage');
    if (savedPage) {
      const pageNumber = parseInt(savedPage, 10);
      if (pageNumber > 0) {
        this.currentPage = pageNumber;
        // Clear the saved page after restoring
        localStorage.removeItem('advertPreviousPage');
      }
    } else {
      // If no saved page, start at page 1
      this.currentPage = 1;
    }
  }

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
