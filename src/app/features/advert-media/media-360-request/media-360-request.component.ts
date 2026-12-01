import { CommonModule } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { NavbarFullComponent } from '../../../components/navbar-full/navbar-full.component';
import {
  CaptureSlotPickerComponent,
  CaptureSlotSelection
} from '../capture-slot-picker/capture-slot-picker.component';
import { AuthLoginService } from '../../auth/auth.service';
import { AdvertService } from '../../advert/advert.service';
import { PaymentService } from '../../../shared/services/payment.service';
import {
  AdvertMediaPackage,
  AdvertMediaService,
  MEDIA_360_EXAMPLE_TOUR_URL,
  MEDIA_PRICE_CURRENCY
} from '../advert-media.service';

interface MediaBenefit {
  icon: string;
  title: string;
  copy: string;
}

@Component({
  selector: 'app-media-360-request',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink, NavbarFullComponent, CaptureSlotPickerComponent],
  templateUrl: './media-360-request.component.html',
  styleUrl: './media-360-request.component.scss'
})
export class Media360RequestComponent implements OnInit {
  advertId = 0;
  advertTitle = '';
  readonly currencySymbol = MEDIA_PRICE_CURRENCY;
  isLoading = true;
  formError = '';

  readonly exampleTourUrl = MEDIA_360_EXAMPLE_TOUR_URL;
  readonly safeExampleTourUrl: SafeResourceUrl;
  readonly packages: AdvertMediaPackage[];
  selectedPackageId = 'tour-standard';

  readonly requestForm;

  readonly benefits: MediaBenefit[] = [
    {
      icon: 'mdi-account-group-outline',
      title: 'More enquiries from the same listing',
      copy: 'A walkthrough gives buyers a reason to stay on your advert instead of scrolling past it. The longer they explore, the more likely they are to enquire.'
    },
    {
      icon: 'mdi-clock-fast',
      title: 'Faster sales cycles',
      copy: 'Buyers arrive already knowing the layout, so they visit to confirm a decision rather than to make one. That removes whole rounds of back-and-forth.'
    },
    {
      icon: 'mdi-filter-check-outline',
      title: 'Better qualified inspections',
      copy: 'People who cannot picture themselves in the property rule it out online. The ones who book have already walked it twice.'
    },
    {
      icon: 'mdi-earth',
      title: 'Open for interstate and overseas buyers',
      copy: 'Anyone who cannot attend in person can still tour the property in full, which widens the pool of people able to make an offer.'
    },
    {
      icon: 'mdi-hours-24',
      title: 'An open house that never closes',
      copy: 'The tour keeps working at midnight, on weekdays and while you sleep, with no extra time from you or your agent.'
    },
    {
      icon: 'mdi-ruler-square',
      title: 'Fewer questions to answer twice',
      copy: 'Measured floor plans and room dimensions travel with the tour, so the same size and layout questions stop arriving in your inbox.'
    }
  ];

  readonly howItWorks = [
    'Send this request with a preferred capture date and access details.',
    'Our scanning team confirms the appointment and visits the property.',
    'The capture takes one to three hours depending on floor area.',
    'Your finished tour is published to this advert within the package turnaround.'
  ];

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private fb: FormBuilder,
    private authService: AuthLoginService,
    private advertService: AdvertService,
    private mediaService: AdvertMediaService,
    private paymentService: PaymentService,
    sanitizer: DomSanitizer
  ) {
    this.packages = this.mediaService.getPackages('360Video');
    this.safeExampleTourUrl = sanitizer.bypassSecurityTrustResourceUrl(MEDIA_360_EXAMPLE_TOUR_URL);

    this.requestForm = this.fb.group({
      contactName: ['', Validators.required],
      contactPhone: ['', Validators.required],
      contactEmail: ['', [Validators.required, Validators.email]],
      preferredDate: ['', Validators.required],
      accessNotes: ['']
    });
  }

  ngOnInit(): void {
    const id = Number(this.route.snapshot.paramMap.get('advertId') || 0);
    this.advertId = Number.isFinite(id) && id > 0 ? Math.trunc(id) : 0;

    if (this.advertId <= 0) {
      this.router.navigate(['/404']);
      return;
    }

    if (!this.authService.loggedIn()) {
      this.router.navigate(['/auth/login'], {
        queryParams: { returnUrl: this.router.url }
      });
      return;
    }

    // Ordered already for this advert: back to the choice, which says so.
    this.mediaService.getTaken(this.advertId).subscribe((taken) => {
      if (this.mediaService.isTaken(taken, '360Video')) {
        this.router.navigate(['/advert-media/select', this.advertId]);
      }
    });

    this.restoreDraft();
    this.applyContactDefaults();
    this.loadAdvert();
  }

  /**
   * Prefills the signed in user's details, without touching anything they have
   * already typed or that came back with a restored draft.
   */
  private applyContactDefaults(): void {
    const contact = this.mediaService.getCurrentUserContact();
    const patch: Record<string, string> = {};

    const isBlank = (control: string) =>
      String(this.requestForm.get(control)?.value ?? '').trim() === '';

    if (contact.fullName && isBlank('contactName')) {
      patch['contactName'] = contact.fullName;
    }

    if (contact.phone && isBlank('contactPhone')) {
      patch['contactPhone'] = contact.phone;
    }

    if (contact.email && isBlank('contactEmail')) {
      patch['contactEmail'] = contact.email;
    }

    if (Object.keys(patch).length > 0) {
      this.requestForm.patchValue(patch);
    }
  }

  showSlotPicker = false;
  selectedSlotLabel = '';
  selectedSlotEnd = '';

  /** The live hold on the chosen slot, so nobody else is offered it. */
  holdBookingId = 0;
  holdExpiresOn = '';
  isHolding = false;
  holdError = '';

  openSlotPicker(): void {
    this.showSlotPicker = true;
  }

  closeSlotPicker(): void {
    this.showSlotPicker = false;
  }

  /**
   * The form holds the UTC instant; the label is what the buyer reads.
   *
   * Picking also takes a hold on the slot, which is what stops a second buyer
   * being shown the same time. Any previous hold is dropped only once the new
   * one succeeds, so a failed swap leaves the buyer with the slot they had.
   */
  onSlotChosen(selection: CaptureSlotSelection): void {
    const previousHold = this.holdBookingId;

    this.requestForm.patchValue({ preferredDate: selection.startDate });
    this.selectedSlotEnd = selection.endDate;
    this.selectedSlotLabel = selection.label;
    this.showSlotPicker = false;
    this.formError = '';
    this.holdError = '';
    this.isHolding = true;

    // The package id is the catalogue product code, as checkout also assumes.
    // The videographer travels with it: the buyer picked this person off a card
    // with their rating on it, so the API books them or refuses rather than
    // quietly handing the job to whoever else is spare.
    this.paymentService.holdSlot(
      selection.startDate, this.advertId, this.selectedPackageId, selection.videographerUserId)
      .subscribe({
        next: (hold) => {
          this.isHolding = false;

          if (!hold) {
            this.holdError = 'That slot could not be held. Please pick another time.';
            return;
          }

          this.holdBookingId = hold.bookingId;
          this.holdExpiresOn = hold.expiresOn ?? '';

          if (previousHold > 0 && previousHold !== hold.bookingId) {
            this.paymentService.releaseHold(previousHold).subscribe({ error: () => { } });
          }
        },
        error: (error) => {
          this.isHolding = false;
          this.holdBookingId = previousHold;
          this.holdError = error?.error?.responseBody?.description
            || 'That time has just been taken. Please pick another slot.';
        }
      });
  }

  /** Shown so the buyer knows the slot is theirs, and for how long. */
  get holdMinutesLeft(): number {
    if (!this.holdExpiresOn) {
      return 0;
    }

    const remaining = new Date(this.holdExpiresOn).getTime() - Date.now();
    return remaining <= 0 ? 0 : Math.ceil(remaining / 60000);
  }

  get selectedSlotStart(): string {
    return String(this.requestForm.get('preferredDate')?.value ?? '');
  }

  get minPreferredDate(): string {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const year = tomorrow.getFullYear();
    const month = String(tomorrow.getMonth() + 1).padStart(2, '0');
    const day = String(tomorrow.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  get selectedPackage(): AdvertMediaPackage | null {
    return this.mediaService.getPackage('360Video', this.selectedPackageId);
  }

  selectPackage(packageId: string): void {
    this.selectedPackageId = packageId;
    this.formError = '';
  }

  isSelected(packageId: string): boolean {
    return this.selectedPackageId === packageId;
  }

  isInvalid(controlName: string): boolean {
    const control = this.requestForm.get(controlName);
    return !!control && control.invalid && (control.dirty || control.touched);
  }

  buyNow(): void {
    this.requestForm.markAllAsTouched();

    const selected = this.selectedPackage;
    if (!selected) {
      this.formError = 'Please choose a capture package.';
      return;
    }

    if (this.requestForm.invalid) {
      this.formError = 'Please complete the contact and access details before continuing.';
      return;
    }

    this.formError = '';
    this.mediaService.setDraft({
      advertId: this.advertId,
      advertTitle: this.advertTitle,
      currencySymbol: this.currencySymbol,
      requestType: '360Video',
      serviceName: this.mediaService.getServiceName('360Video'),
      packageId: selected.id,
      videoStyleId: '',
      videoStyleName: '',
      contactName: String(this.requestForm.value.contactName || '').trim(),
      contactPhone: String(this.requestForm.value.contactPhone || '').trim(),
      contactEmail: String(this.requestForm.value.contactEmail || '').trim(),
      preferredDate: String(this.requestForm.value.preferredDate || '').trim(),
      preferredSlotLabel: this.selectedSlotLabel,
      holdBookingId: this.holdBookingId,
      holdExpiresOn: this.holdExpiresOn,
      accessNotes: String(this.requestForm.value.accessNotes || '').trim()
    });

    this.router.navigate(['/advert-media/checkout', this.advertId]);
  }

  private restoreDraft(): void {
    const draft = this.mediaService.getDraft();
    if (!draft || draft.advertId !== this.advertId || draft.requestType !== '360Video') {
      return;
    }

    this.selectedPackageId = draft.packageId;
    this.selectedSlotLabel = draft.preferredSlotLabel || '';
    this.holdBookingId = draft.holdBookingId ?? 0;
    this.holdExpiresOn = draft.holdExpiresOn ?? '';
    this.requestForm.patchValue({
      contactName: draft.contactName,
      contactPhone: draft.contactPhone,
      contactEmail: draft.contactEmail,
      preferredDate: draft.preferredDate,
      accessNotes: draft.accessNotes
    });
  }

  private loadAdvert(): void {
    this.isLoading = true;

    this.advertService.getAdvertById(String(this.advertId)).subscribe({
      next: (response) => {
        this.isLoading = false;
        const advert = response?.responseBody?.content ?? {};

        if (!this.mediaService.isAdvertOwner(advert)) {
          this.router.navigate(['/unauthorized']);
          return;
        }

        this.advertTitle = this.mediaService.getAdvertTitle(advert);
      },
      error: () => {
        this.isLoading = false;
        this.router.navigate(['/404']);
      }
    });
  }
}
