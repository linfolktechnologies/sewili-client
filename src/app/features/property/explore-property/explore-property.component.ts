import { CommonModule } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { NgSelectModule } from '@ng-select/ng-select';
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
  imports: [CommonModule, NgSelectModule, FooterComponent, RouterLink,
    CommonModule,
    NavbarFullComponent,
    FooterComponent, TranslatePipe],
  templateUrl: './explore-property.component.html',
  styleUrl: './explore-property.component.scss',
})
export class ExplorePropertyComponent implements OnInit {
  properties: any[] = [];
  maxPrice: any;
  minPrice: any;
  property: any;
  isLoading = false;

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
    this.getPropertiesList();
  }

  getPropertiesList(search?: PropertySearchRequest) {
    this.isLoading = true;

    const searchQuery: RequestModel = {
      Filters: {
      },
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
