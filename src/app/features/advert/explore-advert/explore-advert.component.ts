import { CommonModule } from '@angular/common';
import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef, TrackByFunction } from '@angular/core';
import { NgSelectModule } from '@ng-select/ng-select';
import { FooterComponent } from '../../../shared/widgets/footer/footer.component';
import { RequestModel } from '../../../shared/models/request.model';
import { NavbarFullComponent } from '../../../components/navbar-full/navbar-full.component';
import { RouterLink } from '@angular/router';
import { PropertySearchRequest } from '../../property/extensions/property.search.request';
import { AdvertService } from '../advert.service';
import { Subject, takeUntil, finalize } from 'rxjs';

interface Property {
  id: number;
  image: string;
  name: string;
  sqf: string;
  beds: string;
  baths: string;
  price: string;
}

@Component({
  selector: 'app-grid',
  standalone: true,
  imports: [CommonModule, NgSelectModule, FooterComponent, RouterLink, NavbarFullComponent],
  templateUrl: './explore-advert.component.html',
  styleUrl: './explore-advert.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AdvertComponent implements OnInit, OnDestroy {
  adverts: any[] = [];
  maxPrice: any;
  minPrice: any;
  property: any;
  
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

  constructor(
    private advertService: AdvertService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.setLoadingState(true);
    this.restorePaginationState();
    this.getAdvertsList();
  }

  getAdvertsList(search?: PropertySearchRequest): void {
    this.setLoadingState(true);
    
    const searchQuery: RequestModel = {
      Filters: {},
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

  private setLoadingState(loading: boolean): void {
    this.isLoading = loading;
    this.cdr.markForCheck();
  }

  private handleApiResponse(data: any): void {
    const entities = data?.responseBody?.content?.entities || [];
    this.adverts = entities;
    
    this.updatePaginationData(data);
    this.generatePageNumbers();
    this.savePaginationState();
    this.preCacheImages(entities);
    
    this.cdr.markForCheck();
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
      this.savePaginationState();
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

  // Save pagination state to localStorage
  savePaginationState(): void {
    const state = {
      currentPage: this.currentPage,
      pageSize: this.pageSize,
      totalItems: this.totalItems,
      totalPages: this.totalPages
    };
    localStorage.setItem('advertPaginationState', JSON.stringify(state));
  }

  // Restore pagination state from localStorage
  restorePaginationState(): void {
    const savedState = localStorage.getItem('advertPaginationState');
    if (savedState) {
      try {
        const state = JSON.parse(savedState);
        this.currentPage = state.currentPage || 1;
        this.pageSize = state.pageSize || 10;
        this.totalItems = state.totalItems || 0;
        this.totalPages = state.totalPages || 0;
        console.log('Restored pagination state:', state);
      } catch (error) {
        console.error('Error restoring pagination state:', error);
      }
    }
  }

  // Clear pagination state from localStorage
  clearPaginationState(): void {
    localStorage.removeItem('advertPaginationState');
  }

  // Reset to page 1 and clear saved state
  resetToFirstPage(): void {
    this.currentPage = 1;
    this.clearPaginationState();
    this.getAdvertsList();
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
