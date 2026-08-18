import { CommonModule } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
  RentalApplicationService,
  RentalApplicationWithAdvertDto
} from '../../rental-application/rental-application.service';

/** One application someone sent for a property the signed in user owns. */
interface ApplicantCard {
  applicationId: number;
  advertId: number;
  propertyTitle: string;
  address: string;
  applicantName: string;
  applicantCount: number;
  expectedRent: number | null;
  moveInDate: string;
  submittedOn: string;
  statement: string;
  status: string;
  image: string;
}

@Component({
  selector: 'app-user-applicants',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './user-applicants.component.html',
  styleUrl: './user-applicants.component.scss'
})
export class UserApplicantsComponent implements OnInit {
  applicants: ApplicantCard[] = [];
  isLoading = false;
  loadError = '';

  /** Set when arriving from a notification, so that row can be highlighted. */
  highlightApplicationId = 0;

  constructor(
    private rentalApplicationService: RentalApplicationService,
    private route: ActivatedRoute
  ) { }

  ngOnInit(): void {
    this.route.queryParamMap.subscribe((params) => {
      this.highlightApplicationId = Number(params.get('applicationId') || 0);
    });

    this.load();
  }

  load(): void {
    this.isLoading = true;
    this.loadError = '';

    this.rentalApplicationService.getReceivedApplications().subscribe({
      next: (response) => {
        this.isLoading = false;
        const records = this.toCollection(response?.responseBody?.content);
        this.applicants = records.map((item) => this.mapToCard(item));
        this.sortHighlightedFirst();
      },
      error: (error) => {
        this.isLoading = false;
        this.loadError = String(
          error?.error?.responseBody?.description
          ?? error?.error?.message
          ?? 'Failed to load applicants.'
        ).trim();
      }
    });
  }

  /** The one the notification pointed at goes to the top, so it is not hunted for. */
  private sortHighlightedFirst(): void {
    if (this.highlightApplicationId <= 0) {
      return;
    }

    this.applicants.sort((a, b) =>
      (b.applicationId === this.highlightApplicationId ? 1 : 0) -
      (a.applicationId === this.highlightApplicationId ? 1 : 0));
  }

  isHighlighted(item: ApplicantCard): boolean {
    return item.applicationId === this.highlightApplicationId;
  }

  formatRent(value: number | null): string {
    if (value === null || !Number.isFinite(value)) {
      return 'Not stated';
    }

    return `LKR ${value.toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
  }

  formatDate(value: string): string {
    const date = new Date(String(value || '').trim());

    if (Number.isNaN(date.getTime())) {
      return 'Not set';
    }

    return date.toLocaleDateString('en-GB', {
      day: 'numeric', month: 'short', year: 'numeric'
    });
  }

  statusTone(status: string): string {
    const value = (status || '').toLowerCase();

    if (value.includes('reject')) return 'rejected';
    if (value.includes('success') || value.includes('approve')) return 'successful';
    return 'submitted';
  }

  private mapToCard(item: RentalApplicationWithAdvertDto): ApplicantCard {
    const application: any = (item as any)?.RentalApplication ?? (item as any)?.rentalApplication ?? {};
    const advert: any = (item as any)?.Advert ?? (item as any)?.advert ?? {};
    const users: any[] = Array.isArray(application.rentalApplicationUsers)
      ? application.rentalApplicationUsers
      : [];

    // The primary applicant is the one who submitted; invited people follow.
    const primary = users.find((u) => u?.userId) ?? users[0] ?? {};

    return {
      applicationId: Number(application.id ?? 0),
      advertId: Number(application.advertId ?? advert.id ?? 0),
      propertyTitle: String(advert.title ?? 'Your property'),
      address: String(advert.address ?? advert.location ?? '').trim(),
      applicantName: String(
        primary.fullName ?? primary.name ?? primary.emailAddress ?? 'Applicant'
      ).trim(),
      applicantCount: Number(application.noOfTenants ?? users.length ?? 0),
      expectedRent: this.toNumber(application.expectedRentalAmount),
      moveInDate: String(application.expectedMoveInDate ?? ''),
      submittedOn: String(application.createdOn ?? ''),
      statement: String(application.generalStatement ?? '').trim(),
      status: String(application.applicationStatus ?? 'Submitted'),
      image: String(advert.coverImage ?? advert.image ?? '/assets/images/property/1.jpg')
    };
  }

  private toNumber(value: any): number | null {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  }

  private toCollection(value: any): RentalApplicationWithAdvertDto[] {
    if (Array.isArray(value)) return value;
    if (Array.isArray(value?.entities)) return value.entities;
    if (Array.isArray(value?.Entities)) return value.Entities;
    return [];
  }
}
