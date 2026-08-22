import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  AdvertBasicInfoDto,
  RentalApplicationDto,
  RentalApplicationService,
  RentalApplicationWithAdvertDto
} from '../../rental-application/rental-application.service';
import { PlaceLinePipe, TranslatePipe } from '../../../shared/i18n/translate.pipe';

/**
 * The states an application can be in, mirroring
 * sewili.data.domain.Enums.ApplicationStatus.
 */
type ApplicationStatusKey = 'submitted' | 'onreview' | 'progressing' | 'rejected' | 'successful';

interface UserApplicationCard {
  id: number;
  advertId: number;
  title: string;
  address: string;
  minPrice: number | null;
  maxPrice: number | null;
  image: string;
  description: string;
  submittedOn: string;
  status: ApplicationStatusKey;
}

@Component({
  selector: 'app-user-applications',
  standalone: true,
  imports: [CommonModule, RouterLink, PlaceLinePipe, TranslatePipe],
  templateUrl: './user-applications.component.html',
  styleUrl: './user-applications.component.scss'
})
export class UserApplicationsComponent {
  applications: UserApplicationCard[] = [];
  isLoading = false;
  loadError = '';

  constructor(private rentalApplicationService: RentalApplicationService) {}

  ngOnInit(): void {
    this.loadUserApplications();
  }

  getStatusLabel(status: ApplicationStatusKey): string {
    if (status === 'onreview') return 'Under review';
    if (status === 'progressing') return 'Progressing';
    if (status === 'rejected') return 'Not successful';
    if (status === 'successful') return 'Successful';
    return 'Submitted';
  }

  getStatusIcon(status: ApplicationStatusKey): string {
    if (status === 'onreview') return 'mdi-file-search-outline';
    if (status === 'progressing') return 'mdi-progress-clock';
    if (status === 'rejected') return 'mdi-close-circle-outline';
    if (status === 'successful') return 'mdi-check-circle-outline';
    return 'mdi-timer-sand';
  }

  getDisplayPrice(item: UserApplicationCard): string {
    if (item.minPrice === null || Number.isNaN(item.minPrice)) {
      return 'Contact for price';
    }

    if (item.maxPrice !== null && Number.isFinite(item.maxPrice) && item.maxPrice > item.minPrice) {
      return `LKR ${this.formatAmount(item.minPrice)} - ${this.formatAmount(item.maxPrice)}`;
    }

    return `LKR ${this.formatAmount(item.minPrice)}`;
  }

  private loadUserApplications(): void {
    const username = this.resolveCurrentUserName();
    if (!username) {
      this.loadError = 'Unable to identify current user. Please sign in again.';
      return;
    }

    this.isLoading = true;
    this.loadError = '';

    this.rentalApplicationService.getRentalApplicationsByUser(username).subscribe({
      next: (response) => {
        const content = response?.responseBody?.content;
        const records = this.toCollection(content);
        this.applications = records.map((item) => this.mapToCard(item));
        this.isLoading = false;
      },
      error: (error) => {
        this.isLoading = false;
        this.loadError = String(
          error?.error?.responseBody?.description?.[0]
          ?? error?.error?.message
          ?? 'Failed to load rental applications.'
        ).trim();
      }
    });
  }

  private resolveCurrentUserName(): string | null {
    if (typeof window === 'undefined' || !window.localStorage) {
      return null;
    }

    const authUser = this.readStoredAuthUser();
    const candidates = [
      authUser?.userName,
      authUser?.username,
      authUser?.UserName,
      localStorage.getItem('userName'),
      sessionStorage.getItem('userName')
    ];

    for (const candidate of candidates) {
      const normalized = String(candidate || '').trim();
      if (normalized) {
        return normalized;
      }
    }

    return null;
  }

  private toCollection(value: any): RentalApplicationWithAdvertDto[] {
    if (Array.isArray(value)) {
      return value;
    }

    if (Array.isArray(value?.entities)) {
      return value.entities;
    }

    if (Array.isArray(value?.Entities)) {
      return value.Entities;
    }

    return [];
  }

  private mapToCard(item: RentalApplicationWithAdvertDto): UserApplicationCard {
    const rawItem = item as any;
    const application = (rawItem?.RentalApplication || rawItem?.rentalApplication || {}) as any;
    const advertRoot = (rawItem?.Advert || rawItem?.advert || {}) as any;
    const advert = (advertRoot?.Advert || advertRoot?.advert || advertRoot) as any;

    const advertId =
      this.toPositiveInt(advert?.Id ?? advert?.id)
      || this.toPositiveInt(application?.advertId ?? application?.AdvertId)
      || 0;
    const title = this.firstNonEmptyString(advert?.Title, advert?.title, 'Advert');
    const address = this.compactAddress(advert);

    return {
      id: this.toPositiveInt(application?.id ?? application?.Id ?? application?.rentalApplicationId ?? application?.RentalApplicationId) || 0,
      advertId,
      title,
      address,
      minPrice: this.toNullableNumber(advert?.MinimumPrice ?? advert?.minimumPrice ?? advert?.MinimumValue ?? advert?.minimumValue ?? advert?.Price ?? advert?.price),
      maxPrice: this.toNullableNumber(advert?.MaximumPrice ?? advert?.maximumPrice ?? advert?.MaximumValue ?? advert?.maximumValue),
      image: this.firstNonEmptyString(advert?.CoverImage, advert?.coverImage, advert?.Image, advert?.image, 'assets/images/property/1.jpg'),
      description: this.firstNonEmptyString(advert?.Description, advert?.description, advert?.Title, advert?.title, 'No advert description available.'),
      submittedOn: this.toDateLabel(application?.createdOn ?? application?.CreatedOn),
      status: this.normalizeStatus(
        application?.applicationStatusName ?? application?.ApplicationStatusName,
        application?.applicationStatus ?? application?.ApplicationStatus
      )
    };
  }

  private readStoredAuthUser(): any {
    const rawLocal = localStorage.getItem('authUser');
    const rawSession = sessionStorage.getItem('authUser');
    const raw = rawLocal || rawSession;

    if (!raw) {
      return null;
    }

    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  /**
   * The name is what the API is asked for; the number is only a fallback for a
   * response that predates it. Reading the number alone is what made a rejected
   * application show as "Submitted": the enum gained OnReview and Progressing
   * in the middle, so Rejected moved from 2 to 4 and every case fell through to
   * the default.
   */
  private normalizeStatus(name: unknown, numeric: unknown): ApplicationStatusKey {
    const normalized = String(name || '').trim().toLowerCase();

    if (normalized) {
      if (normalized.includes('reject')) return 'rejected';
      if (normalized.includes('success') || normalized.includes('approve') || normalized.includes('accepted')) {
        return 'successful';
      }
      if (normalized.includes('review')) return 'onreview';
      if (normalized.includes('progress')) return 'progressing';
      if (normalized.includes('submit')) return 'submitted';
    }

    switch (Number(numeric)) {
      case 2: return 'onreview';
      case 3: return 'progressing';
      case 4: return 'rejected';
      case 5: return 'successful';
      default: return 'submitted';
    }
  }

  private compactAddress(advert: any): string {
    const parts = [
      advert?.Unit ?? advert?.unit,
      advert?.Street ?? advert?.street,
      advert?.CityName ?? advert?.cityName,
      advert?.StateOrProvince ?? advert?.stateOrProvince,
      advert?.Country ?? advert?.country,
      advert?.PostalCode ?? advert?.postalCode
    ]
      .map((item) => String(item || '').trim())
      .filter((item) => item !== '');

    return parts.length > 0 ? parts.join(', ') : 'Address not provided';
  }

  private toDateLabel(value: unknown): string {
    const raw = String(value || '').trim();
    if (!raw) {
      return 'N/A';
    }

    const date = new Date(raw);
    if (Number.isNaN(date.getTime())) {
      return 'N/A';
    }

    return date.toLocaleDateString('en-CA');
  }

  private formatAmount(value: number): string {
    return new Intl.NumberFormat('en-LK', { maximumFractionDigits: 0 }).format(value);
  }

  private toPositiveInt(value: unknown): number | null {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed > 0 ? Math.trunc(parsed) : null;
  }

  private toNullableNumber(value: unknown): number | null {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }

  private firstNonEmptyString(...values: unknown[]): string {
    for (const value of values) {
      const normalized = String(value || '').trim();
      if (normalized) {
        return normalized;
      }
    }

    return '';
  }
}
