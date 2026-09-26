import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import {
  AdvertBasicInfoDto,
  RentalApplicationDto,
  RentalApplicationService,
  RentalApplicationWithAdvertDto
} from '../../rental-application/rental-application.service';
import { TenancyService } from '../../tenancy/tenancy.service';
import { PlaceLinePipe, TranslatePipe } from '../../../shared/i18n/translate.pipe';
import { DatePickerComponent } from '../../../shared/widgets/date-picker/date-picker.component';
import { advertRoute } from '../../../shared/routing/advert-link';

/**
 * The states an application can be in, mirroring
 * sewili.data.domain.Enums.ApplicationStatus.
 */
type ApplicationStatusKey = 'submitted' | 'onreview' | 'progressing' | 'rejected' | 'successful';

interface UserApplicationCard {
  id: number;
  advertId: number;

  /** The public code the link is built from; the id is for the API only. */
  advertCode: string;
  title: string;
  address: string;
  minPrice: number | null;
  maxPrice: number | null;
  image: string;
  description: string;
  submittedOn: string;
  status: ApplicationStatusKey;

  /**
   * The date the poster said the property is free from, as yyyy-MM-dd.
   *
   * Only used to suggest a move-in date when the offer is accepted. Empty when
   * the poster left it off the advert, in which case the form opens on today
   * rather than on nothing.
   */
  availableFrom: string;

  /**
   * The agreement raised when this offer was accepted, if there is one.
   *
   * Its presence is what replaces the accept button with the state of the
   * tenancy: an offer can only be accepted once, and an application that has
   * already produced an agreement must not offer to produce a second.
   */
  agreement: AcceptedAgreement | null;
}

/** The part of an agreement this page shows. */
interface AcceptedAgreement {
  code: string;
  statusName: string;
  moveInDate: string;
}

@Component({
  selector: 'app-user-applications',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, PlaceLinePipe, TranslatePipe, DatePickerComponent],
  templateUrl: './user-applications.component.html',
  styleUrl: './user-applications.component.scss'
})
export class UserApplicationsComponent {
  /**
   * The advert's own address, for the template.
   *
   * Exposed as a member because a template can only reach what the class
   * exposes - and it is the shared helper rather than a copy, so this page
   * cannot drift back to linking by row id on its own.
   */
  readonly advertRoute = advertRoute;
  applications: UserApplicationCard[] = [];
  isLoading = false;
  loadError = '';

  // ---------- the accept-offer dialog ----------

  /** The card being answered, or null when the dialog is closed. */
  offerCard: UserApplicationCard | null = null;

  /** yyyy-MM-dd. Seeded from the advert, then whatever the tenant picks. */
  offerMoveInDate = '';

  offerSaving = false;
  offerError = '';

  /** Today, as yyyy-MM-dd. Nobody moves in yesterday. */
  readonly earliestMoveIn = new Date().toISOString().slice(0, 10);

  /**
   * Two years out. Not a rule, a guard rail: it keeps the year dropdown short,
   * and a move-in date in 2049 is a typo rather than a plan.
   */
  readonly latestMoveIn = new Date(new Date().getFullYear() + 2, 11, 31)
    .toISOString()
    .slice(0, 10);

  constructor(
    private rentalApplicationService: RentalApplicationService,
    private tenancyService: TenancyService,
    private toastr: ToastrService
  ) {}

  ngOnInit(): void {
    this.loadUserApplications();
  }

  // =====================================================================
  // Accepting the offer
  // =====================================================================

  /**
   * Whether this card should offer the accept button.
   *
   * Successful means the landlord picked them; it does not mean they have
   * answered. Once an agreement exists the answer has been given, so the card
   * shows the tenancy instead.
   */
  canAcceptOffer(item: UserApplicationCard): boolean {
    return item.status === 'successful' && item.agreement === null && item.id > 0;
  }

  /**
   * Opens the dialog with the poster's own availability already filled in.
   *
   * The suggestion matters more than it looks: the landlord published a date
   * the property is free from, and asking the tenant to name one from memory
   * produces a date the landlord then has to negotiate back. Where the advert
   * gave no date, or gave one that has already passed, today is offered - a
   * date in the past cannot be agreed to.
   */
  openOfferDialog(item: UserApplicationCard, event?: Event): void {
    // The whole card is a link to the listing. Without this the dialog opens
    // and the router immediately navigates away from it.
    event?.stopPropagation();
    event?.preventDefault();

    this.offerCard = item;
    this.offerError = '';
    this.offerSaving = false;

    const suggested = item.availableFrom;
    this.offerMoveInDate = suggested && suggested >= this.earliestMoveIn
      ? suggested
      : this.earliestMoveIn;
  }

  closeOfferDialog(): void {
    if (this.offerSaving) {
      return;
    }

    this.offerCard = null;
    this.offerError = '';
  }

  /** True when the advert's own date is what is showing. */
  get isSuggestedDate(): boolean {
    return !!this.offerCard
      && !!this.offerCard.availableFrom
      && this.offerCard.availableFrom === this.offerMoveInDate;
  }

  confirmAcceptOffer(): void {
    const card = this.offerCard;

    if (!card || this.offerSaving) {
      return;
    }

    if (!this.offerMoveInDate) {
      this.offerError = 'Please choose the date you plan to move in.';
      return;
    }

    if (this.offerMoveInDate < this.earliestMoveIn) {
      this.offerError = 'The move-in date cannot be in the past.';
      return;
    }

    this.offerSaving = true;
    this.offerError = '';

    this.tenancyService.respondToOffer({
      rentalApplicationId: card.id,
      accept: true,
      moveInDate: this.offerMoveInDate
    }).subscribe({
      next: (response) => {
        this.offerSaving = false;

        if (response?.responseBody?.isSuccessful === false) {
          this.offerError = this.describeError(response);
          return;
        }

        this.offerCard = null;
        this.toastr.success(
          'Offer accepted. The landlord has been told and will send you the agreement.'
        );

        // Re-read rather than patch the card in place: the agreement's code and
        // status come from the server, and inventing them here is how a page
        // ends up showing a tenancy the database does not have.
        this.loadUserApplications();
      },
      error: (error) => {
        this.offerSaving = false;
        this.offerError = this.describeError(error?.error) || 'Could not accept the offer.';
      }
    });
  }

  private describeError(payload: any): string {
    return String(
      payload?.responseBody?.description?.[0]
      ?? payload?.description?.[0]
      ?? payload?.message
      ?? ''
    ).trim();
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

        // Second, and deliberately not awaited with the first. The cards are
        // worth showing without it; all it decides is whether a successful card
        // offers the button or reports the tenancy, and a tenancy service that
        // is down should not blank the page.
        this.loadAgreements();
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

  /**
   * Marks the cards whose offer has already been answered.
   *
   * Quiet on purpose, and quiet at the interceptor rather than only here. The
   * error callback below runs after the interceptor has already acted, so
   * swallowing the failure in this component did nothing to stop a 401 from
   * clearing the session: this lookup signed people out of the whole site the
   * moment they opened their applications. The worst case now is a card that
   * offers to accept an offer already accepted, which the server refuses.
   */
  private loadAgreements(): void {
    this.tenancyService.getMyAgreements(true).subscribe({
      next: (response) => {
        const agreements = this.toCollection(response?.responseBody?.content) as any[];

        if (!Array.isArray(agreements) || agreements.length === 0) {
          return;
        }

        const byApplication = new Map<number, AcceptedAgreement>();

        for (const raw of agreements) {
          const applicationId = this.toPositiveInt(
            raw?.rentalApplicationId ?? raw?.RentalApplicationId
          );

          if (!applicationId) {
            continue;
          }

          byApplication.set(applicationId, {
            code: this.firstNonEmptyString(raw?.agreementCode, raw?.AgreementCode),
            statusName: this.firstNonEmptyString(raw?.statusName, raw?.StatusName, 'Draft'),
            moveInDate: this.toIsoDate(raw?.moveInDate ?? raw?.MoveInDate)
          });
        }

        for (const card of this.applications) {
          card.agreement = byApplication.get(card.id) ?? null;
        }
      },
      error: () => {
        // Nothing to say to the user about it.
      }
    });
  }

  /**
   * What the landlord is doing with the agreement, in words the tenant can act
   * on. The enum name is accurate and means nothing to somebody waiting for a
   * lease.
   */
  agreementStateLabel(agreement: AcceptedAgreement): string {
    const status = agreement.statusName.toLowerCase();

    if (status.includes('offered')) return 'Agreement sent to you - please review it';
    if (status.includes('accepted')) return 'You accepted the agreement';
    if (status.includes('rejected') || status.includes('declined')) return 'You declined the agreement';
    if (status.includes('condition')) return 'Move-in condition report is due';
    if (status.includes('active')) return 'Tenancy is active';
    if (status.includes('ended')) return 'Tenancy has ended';
    if (status.includes('cancelled')) return 'Agreement was cancelled';

    return 'Offer accepted - waiting for the landlord to send the agreement';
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
    const advertCode = this.firstNonEmptyString(advert?.AdvertCode, advert?.advertCode, '');
    const title = this.firstNonEmptyString(advert?.Title, advert?.title, 'Advert');
    const address = this.compactAddress(advert);

    return {
      id: this.toPositiveInt(application?.id ?? application?.Id ?? application?.rentalApplicationId ?? application?.RentalApplicationId) || 0,
      advertId,
      advertCode,
      title,
      address,
      minPrice: this.toNullableNumber(advert?.MinimumPrice ?? advert?.minimumPrice ?? advert?.MinimumValue ?? advert?.minimumValue ?? advert?.Price ?? advert?.price),
      maxPrice: this.toNullableNumber(advert?.MaximumPrice ?? advert?.maximumPrice ?? advert?.MaximumValue ?? advert?.maximumValue),
      image: this.firstNonEmptyString(advert?.CoverImage, advert?.coverImage, advert?.Image, advert?.image, 'assets/images/property/1.jpg'),
      description: this.firstNonEmptyString(advert?.Description, advert?.description, advert?.Title, advert?.title, 'No advert description available.'),
      submittedOn: this.toDateLabel(application?.createdOn ?? application?.CreatedOn),
      availableFrom: this.toIsoDate(advert?.DateAvailableFrom ?? advert?.dateAvailableFrom),

      // Filled in by loadAgreements, which arrives a moment later.
      agreement: null,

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

      // The applicant's own answer to the offer. Without these two the fallback
      // reported an accepted offer as "Submitted", which is the same class of
      // bug that put Rejected back to Submitted when the enum last grew.
      case 6: return 'successful';
      case 7: return 'rejected';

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

  /**
   * yyyy-MM-dd, or '' - the shape the date picker speaks.
   *
   * Anything before 1900 is treated as absent: .NET's DateTime.MinValue
   * serialises as year 0001, and offering 01/01/0001 as a suggested move-in
   * date is how somebody accepts a date nobody chose.
   */
  private toIsoDate(value: unknown): string {
    const raw = String(value || '').trim();

    if (!raw) {
      return '';
    }

    const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);

    if (match) {
      return Number(match[1]) >= 1900 ? match[0] : '';
    }

    const parsed = new Date(raw);

    if (Number.isNaN(parsed.getTime()) || parsed.getFullYear() < 1900) {
      return '';
    }

    const month = String(parsed.getMonth() + 1).padStart(2, '0');
    const day = String(parsed.getDate()).padStart(2, '0');

    return `${parsed.getFullYear()}-${month}-${day}`;
  }

  /** dd/MM/yyyy, for showing a date the picker holds as ISO. */
  readableDate(iso: string): string {
    if (!iso) {
      return '';
    }

    const [y, m, d] = iso.split('-');
    return `${d}/${m}/${y}`;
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
