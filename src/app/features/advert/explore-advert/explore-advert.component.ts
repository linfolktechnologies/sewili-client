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
  AdvertType?: number;
  IsAuction?: boolean;
}

@Component({
  selector: 'app-grid',
  standalone: true,
  imports: [CommonModule, NgSelectModule, FooterComponent, RouterLink, NavbarFullComponent, FormsModule],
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

  constructor(
    private advertService: AdvertService,
    private authService: AuthLoginService,
    private masterLocationService: MasterLocationService,
    private route: ActivatedRoute,
    private router: Router,
    private cdr: ChangeDetectorRef
  ) { }

  ngOnInit(): void {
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
    this.currentPage = 1;
    this.getAdvertsList();
  }

  isListingMode(mode: ListingMode): boolean {
    return this.selectedListingMode === mode;
  }

  private applyListingModeToFilters(): void {
    delete this.filters.AdvertType;
    delete this.filters.IsAuction;

    if (this.selectedListingMode === 'rent') {
      this.filters.AdvertType = 1;
      this.filters.IsAuction = false;
      return;
    }

    if (this.selectedListingMode === 'buy') {
      this.filters.AdvertType = 3;
      this.filters.IsAuction = false;
      return;
    }

    if (this.selectedListingMode === 'auction') {
      this.filters.IsAuction = true;
    }
  }

  applyFilters(): void {
    this.currentPage = 1;
    this.getAdvertsList();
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

  private handleApiResponse(data: any): void {
    const entities = data?.responseBody?.content?.entities || [];
    this.adverts = entities.map((item: any) => ({
      ...item,
      isFavourite: this.toBoolean(item?.isFavourite ?? item?.IsFavourite),
    }));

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
