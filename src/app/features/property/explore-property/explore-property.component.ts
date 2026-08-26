import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NgSelectModule } from '@ng-select/ng-select';
import { Subject } from 'rxjs';
import { debounceTime, distinctUntilChanged } from 'rxjs/operators';
import { LocationOption, MasterLocationService } from '../../../shared/services/master-location.service';
import { FooterComponent } from '../../../shared/widgets/footer/footer.component';
import { PropertyService } from '../property.service';
import { PropertySearchRequest } from '../extensions/property.search.request';
import { RequestModel } from '../../../shared/models/request.model';
import { NavbarFullComponent } from '../../../components/navbar-full/navbar-full.component';
import { RouterLink } from '@angular/router';
import { DialogService } from '../../../shared/services/dialog.service';
import { TranslatePipe } from '../../../shared/i18n/translate.pipe';

@Component({
  selector: 'app-grid',
  standalone: true,
  imports: [CommonModule, FormsModule, NgSelectModule, FooterComponent, RouterLink,
    CommonModule,
    NavbarFullComponent,
    FooterComponent, TranslatePipe],
  templateUrl: './explore-property.component.html',
  styleUrl: './explore-property.component.scss',
})
export class ExplorePropertyComponent implements OnInit {
  private readonly locations = inject(MasterLocationService);

  properties: any[] = [];
  maxPrice: any;
  minPrice: any;
  property: any;
  isLoading = false;

  // ---------- what the search is narrowed by ----------
  //
  // These reach the API as Filters. Every one of them was already declared on
  // the request DTO and none was ever read: the repository paged the whole
  // table, so this form did nothing whatever was typed into it.

  /** Matched against the property's address, its description and its advert's headline. */
  title = '';

  /** Province, district and city, in descending order of breadth. */
  province = '';
  district = '';
  city = '';

  propertyType: number | null = null;
  bedrooms: number | null = null;
  priceMin: number | null = null;
  priceMax: number | null = null;

  provinceList: LocationOption[] = [];
  districtList: LocationOption[] = [];
  cityList: LocationOption[] = [];

  provinceLoading = false;
  districtLoading = false;
  cityLoading = false;

  /** Typing shouldn't fire a request per keystroke, or fight the one before it. */
  private readonly typed = new Subject<void>();

  /**
   * The kinds of property somebody can ask for.
   *
   * The values are PropertyType on the server. The old form offered
   * "Residential / Land / Commercial / Industrial / Investment", which are not
   * the values it stores and were never sent anywhere.
   */
  readonly propertyTypes = [
    { value: 1, label: 'House' },
    { value: 2, label: 'Apartment' },
    { value: 3, label: 'Apartment Unit' },
    { value: 4, label: 'Commercial' },
    { value: 5, label: 'Office Complex' },
    { value: 6, label: 'Land' },
    { value: 7, label: 'Commercial Land' },
    { value: 8, label: 'Villa' },
    { value: 9, label: 'Bungalow' },
    { value: 10, label: 'Room' },
    { value: 11, label: 'Studio Apartment' }
  ];

  readonly bedroomOptions = [1, 2, 3, 4, 5];

  currentPage = 1;
  pageSize = 20;
  totalItems = 0;
  totalPages = 1;
  pages: number[] = [];
  paginationFlags: any = {};

  readonly fallbackImages = Array.from({ length: 12 }, (_, i) => `/assets/images/property/${i + 1}.jpg`);

  constructor(private propertyService: PropertyService, private dialogService: DialogService) {

  }
  ngOnInit(): void {
    this.typed.pipe(debounceTime(350), distinctUntilChanged()).subscribe(() => {
      this.currentPage = 1;
      this.getPropertiesList();
    });

    this.loadProvinces();
    this.getPropertiesList();
  }

  // ==================== where ====================
  //
  // Province narrows district, which narrows city. Loaded from the address
  // service the advert form already uses, so the names offered here are the
  // same names stored on an address - which is what makes them match.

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

  onProvinceChange(): void {
    // A narrower filter cannot outlive the broader one it sat inside: a
    // district from the last province would silently match nothing.
    this.district = '';
    this.city = '';
    this.districtList = [];
    this.cityList = [];

    if (this.province) {
      this.districtLoading = true;

      this.locations.searchDistricts(this.province).subscribe({
        next: (list) => {
          this.districtList = list;
          this.districtLoading = false;
        },
        error: () => (this.districtLoading = false)
      });
    }

    this.applyFilters();
  }

  onDistrictChange(): void {
    this.city = '';
    this.cityList = [];

    if (this.province && this.district) {
      this.cityLoading = true;

      this.locations.searchCities(this.province, this.district).subscribe({
        next: (list) => {
          this.cityList = list;
          this.cityLoading = false;
        },
        error: () => (this.cityLoading = false)
      });
    }

    this.applyFilters();
  }

  onTitleChanged(): void {
    this.typed.next();
  }

  get hasFilters(): boolean {
    return !!(this.title || this.province || this.district || this.city
      || this.propertyType || this.bedrooms || this.priceMin || this.priceMax);
  }

  clearFilters(): void {
    this.title = '';
    this.province = '';
    this.district = '';
    this.city = '';
    this.propertyType = null;
    this.bedrooms = null;
    this.priceMin = null;
    this.priceMax = null;
    this.districtList = [];
    this.cityList = [];

    this.applyFilters();
  }

  /** The location line on a card, from whichever parts the address carries. */
  getLocation(item: any): string {
    return [item?.unit, item?.street, item?.cityName || item?.city, item?.district, item?.stateOrProvince]
      .map((part: any) => String(part || '').trim())
      .filter(Boolean)
      .join(', ');
  }

  getPropertiesList(search?: PropertySearchRequest) {
    this.isLoading = true;

    const searchQuery: RequestModel = {
      // Actually sent now. Blank values are omitted rather than sent empty, so
      // a form with one box filled in narrows on that box alone.
      Filters: this.buildFilters(),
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

    this.propertyService.getProperties(searchQuery).subscribe({
      next: (data) => {
        const entities = data?.responseBody?.content?.entities || [];
        this.properties = entities.map((item: any, index: number) => ({
          ...item,
          displayImage: this.resolvePropertyImage(item, index),
        }));
        this.updatePaginationData(data);
        this.generatePageNumbers();
        this.isLoading = false;
      },
      error: (err) => {
        this.isLoading = false;
        console.error("Error fetching properties:", err);
        this.dialogService.error('An error occurred while fetching properties. Please try again.');
      },
    });
  }

  /**
   * The filters, with the empty ones left out.
   *
   * Omitted rather than sent as null: the server treats blank as "not
   * filtering", but a payload carrying eight nulls says nothing about intent
   * and is harder to read in a log than one carrying the two things asked for.
   */
  private buildFilters(): Record<string, unknown> {
    const filters: Record<string, unknown> = {};

    const text = (value: string) => String(value || '').trim();

    if (text(this.title)) { filters['Title'] = text(this.title); }
    if (text(this.province)) { filters['StateOrProvince'] = text(this.province); }
    if (text(this.district)) { filters['District'] = text(this.district); }
    if (text(this.city)) { filters['City'] = text(this.city); }

    if (this.propertyType) { filters['PropertyType'] = this.propertyType; }

    if (this.bedrooms) {
      filters['NoOfRooms'] = this.bedrooms;

      // "3 bedrooms" is a floor, not a requirement - somebody looking for three
      // will take four. An exact match hides most of what they want.
      filters['RoomsNoOrMore'] = true;
    }

    if (this.priceMin != null && this.priceMin > 0) { filters['PriceMin'] = this.priceMin; }
    if (this.priceMax != null && this.priceMax > 0) { filters['PriceMax'] = this.priceMax; }

    return filters;
  }

  applyFilters(): void {
    this.currentPage = 1;
    this.getPropertiesList();
  }

  private updatePaginationData(data: any): void {
    const pagination = data?.responseBody?.content?.pagination;

    if (pagination) {
      this.currentPage = pagination.pageNo || this.currentPage;
      this.totalPages = Math.max(1, pagination.pageCount || 1);
      this.totalItems = pagination.totalRowCount || this.properties.length;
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
    let endPage = Math.min(this.totalPages, startPage + maxVisiblePages - 1);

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
    if (item?.files?.length) {
      const fromFile = item.files.find((f: any) => f?.absolutePath)?.absolutePath;
      if (fromFile) {
        return fromFile;
      }
    }

    const fromFields = item?.image || item?.coverImage || item?.imageUrl;
    if (fromFields) {
      return fromFields;
    }

    const fallbackIndex = this.resolveFallbackImageIndex(item, index);
    return this.fallbackImages[fallbackIndex];
  }

  private resolveFallbackImageIndex(item: any, index: number): number {
    const id = Number(item?.id);
    if (Number.isFinite(id) && id > 0) {
      return id % this.fallbackImages.length;
    }

    return index % this.fallbackImages.length;
  }

  getPropertyName(item: any): string {
    return item?.name || item?.title || item?.address || 'Property';
  }

  getDisplayPrice(item: any): string {
    const value = item?.value || item?.price;
    if (!value) {
      return 'Contact for Price';
    }
    const parsed = Number(value);
    return Number.isFinite(parsed) ? `Rs. ${parsed.toLocaleString('en-US')}` : String(value);
  }

  trackByItemId(index: number, item: any): number {
    return item?.id || index;
  }

  trackByPageNumber(index: number, page: number): number {
    return page;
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
      title: 'Stratagic Location',
      desc: 'If the distribution of letters and words is random, the reader will not be distracted from making.'
    },
    {
      icon: 'mdi mdi-chart-arc',
      title: 'Efficient',
      desc: 'If the distribution of letters and words is random, the reader will not be distracted from making.'
    },
  ]
  // property = [
  //   { id: 1, name: 'Houses' },
  //   { id: 2, name: 'Apartment' },
  //   { id: 3, name: 'Offices' },
  //   { id: 4, name: 'Townhome' },
  // ];

  // minPrice = [
  //   { id: 1, name: '500' },
  //   { id: 2, name: '1000' },
  //   { id: 3, name: '2000' },
  //   { id: 4, name: '3000' },
  //   { id: 5, name: '4000' },
  // ];

  // maxPrice = [
  //   { id: 1, name: '500' },
  //   { id: 2, name: '1000' },
  //   { id: 3, name: '2000' },
  //   { id: 4, name: '3000' },
  //   { id: 5, name: '4000' },
  // ];

  // propertylist: Property[] = propertyData;
}
