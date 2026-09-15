import { CommonModule } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
  RentalApplicationService,
  RentalApplicationWithAdvertDto
} from '../../rental-application/rental-application.service';
import { PlaceLinePipe, TranslatePipe } from '../../../shared/i18n/translate.pipe';

/** One application someone sent for a property the signed in user owns. */
/** One advert with every application sent for it. */
interface AdvertApplicantGroup {
  advertId: number;
  title: string;
  address: string;
  image: string;
  applications: ApplicantCard[];
}

interface ApplicantCard {
  applicationId: number;
  advertId: number;
  propertyTitle: string;
  address: string;
  applicantName: string;
  jointCount: number;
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
  imports: [CommonModule, RouterLink, PlaceLinePipe, TranslatePipe],
  templateUrl: './user-applicants.component.html',
  styleUrl: './user-applicants.component.scss'
})
export class UserApplicantsComponent implements OnInit {
  applicants: ApplicantCard[] = [];

  /** Applications gathered under the advert they were sent for. */
  adverts: AdvertApplicantGroup[] = [];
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
        this.groupByAdvert();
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

  /**
   * One card per advert, its applications inside. An owner thinks in terms of
   * "who wants this property", not one long mixed list.
   */
  private groupByAdvert(): void {
    const groups = new Map<number, AdvertApplicantGroup>();

    for (const applicant of this.applicants) {
      let group = groups.get(applicant.advertId);

      if (!group) {
        group = {
          advertId: applicant.advertId,
          title: applicant.propertyTitle,
          address: applicant.address,
          image: applicant.image,
          applications: []
        };

        groups.set(applicant.advertId, group);
      }

      group.applications.push(applicant);
    }

    // The advert holding the highlighted application leads, then the busiest.
    this.adverts = Array.from(groups.values()).sort((a, b) => {
      const aHas = a.applications.some((x) => this.isHighlighted(x)) ? 1 : 0;
      const bHas = b.applications.some((x) => this.isHighlighted(x)) ? 1 : 0;

      return bHas - aHas || b.applications.length - a.applications.length;
    });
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
    if (value.includes('review')) return 'onreview';
    if (value.includes('progress')) return 'progressing';
    return 'submitted';
  }

  /** Reads as a word on screen, so the number never reaches the page. */
  statusLabel(status: string): string {
    const tone = this.statusTone(status);

    if (tone === 'onreview') return 'Under review';
    if (tone === 'progressing') return 'Progressing';
    if (tone === 'rejected') return 'Not successful';
    if (tone === 'successful') return 'Successful';
    return 'Submitted';
  }

  /**
   * The API sends the status name alongside the numeric enum; the number is a
   * fallback for a response that predates the name. Reading the raw enum value
   * printed "4" on the card and, worse, decoded as "Submitted" elsewhere.
   */
  private statusOf(application: any): string {
    const name = String(
      application?.applicationStatusName ?? application?.ApplicationStatusName ?? ''
    ).trim();

    if (name) {
      return name;
    }

    switch (Number(application?.applicationStatus ?? application?.ApplicationStatus)) {
      case 2: return 'OnReview';
      case 3: return 'Progressing';
      case 4: return 'Rejected';
      case 5: return 'Successful';
      default: return 'Submitted';
    }
  }

  private mapToCard(item: RentalApplicationWithAdvertDto): ApplicantCard {
    const application: any = (item as any)?.RentalApplication ?? (item as any)?.rentalApplication ?? {};
    const advert: any = (item as any)?.Advert ?? (item as any)?.advert ?? {};
    // "users" is what the API sends; the old name is kept as a fallback.
    const users: any[] = Array.isArray(application.users)
      ? application.users
      : Array.isArray(application.rentalApplicationUsers)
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
        application.primaryApplicantName ?? primary.fullName ?? primary.name ?? primary.emailAddress ?? 'Applicant'
      ).trim() || 'Applicant',
      jointCount: Number(application.jointApplicantCount ?? 0),
      // What the applicant stated, as before - not the invitation rows, which
      // include people who have not joined.
      applicantCount: Number(application.noOfTenants ?? 0),
      expectedRent: this.toNumber(application.expectedRentalAmount),
      moveInDate: String(application.expectedMoveInDate ?? ''),
      submittedOn: String(application.createdOn ?? ''),
      statement: String(application.generalStatement ?? '').trim(),
      status: this.statusOf(application),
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
