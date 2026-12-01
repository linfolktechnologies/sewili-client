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
  MARKETING_VIDEO_EXAMPLE_URL,
  MEDIA_PRICE_CURRENCY,
  MarketingVideoStyle
} from '../advert-media.service';

interface MediaBenefit {
  icon: string;
  title: string;
  copy: string;
}

@Component({
  selector: 'app-marketing-video-request',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink, NavbarFullComponent, CaptureSlotPickerComponent],
  templateUrl: './marketing-video-request.component.html',
  styleUrl: './marketing-video-request.component.scss'
})
export class MarketingVideoRequestComponent implements OnInit {
  advertId = 0;
  advertTitle = '';
  readonly currencySymbol = MEDIA_PRICE_CURRENCY;
  isLoading = true;
  formError = '';

  readonly packages: AdvertMediaPackage[];
  readonly styles: MarketingVideoStyle[];
  readonly hasExampleVideo = MARKETING_VIDEO_EXAMPLE_URL.trim() !== '';
  readonly safeExampleVideoUrl: SafeResourceUrl | null;

  selectedPackageId = 'video-feature';
  selectedStyleId = '';

  readonly requestForm;

  readonly benefits: MediaBenefit[] = [
    {
      icon: 'mdi-heart-outline',
      title: 'Sells the feeling, not just the floor plan',
      copy: 'Light through the kitchen window, the walk down the hallway, the street on a Saturday. Video carries the things a photo set cannot.'
    },
    {
      icon: 'mdi-share-variant-outline',
      title: 'Travels further than a listing ever does',
      copy: 'A video gets shared, reposted and pushed by social feeds. The same property reaches people who were never searching the portals.'
    },
    {
      icon: 'mdi-bullhorn-outline',
      title: 'Ready made ad creative',
      copy: 'You get landscape and vertical cuts, so the same shoot feeds your listing page, your social posts and any paid campaign.'
    },
    {
      icon: 'mdi-handshake-outline',
      title: 'Builds trust before the first call',
      copy: 'An agent or owner on camera answering the obvious questions makes the enquiry feel like a follow up rather than a cold approach.'
    },
    {
      icon: 'mdi-map-marker-radius-outline',
      title: 'Shows the neighbourhood, not just the walls',
      copy: 'Buyers commit to a location as much as a property. A short lifestyle segment answers the question photos never can.'
    },
    {
      icon: 'mdi-timer-sand-complete',
      title: 'Keeps working after the campaign',
      copy: 'The finished film stays on the advert and in your library, ready for the next campaign, price change or relist.'
    }
  ];

  readonly howItWorks = [
    'Pick a style and package, then send this request with your preferred shoot date.',
    'The crew confirms the booking and plans the shot list with you.',
    'Filming takes two to four hours depending on the package.',
    'Your edit is delivered and published to this advert within the package turnaround.'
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
    this.packages = this.mediaService.getPackages('MarketingVideo');
    this.styles = this.mediaService.videoStyles;
    this.safeExampleVideoUrl = this.hasExampleVideo
      ? sanitizer.bypassSecurityTrustResourceUrl(MARKETING_VIDEO_EXAMPLE_URL)
      : null;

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
      if (this.mediaService.isTaken(taken, 'MarketingVideo')) {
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
   * being shown the same time. Any previous hold is dropped first so changing
   * your mind does not sit on two slots at once.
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

          // Only now is the old one safe to drop: if the new hold had failed
          // the buyer would still have the slot they started with.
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
    return this.mediaService.getPackage('MarketingVideo', this.selectedPackageId);
  }

  get selectedStyle(): MarketingVideoStyle | null {
    return this.mediaService.getVideoStyle(this.selectedStyleId);
  }

  selectStyle(styleId: string): void {
    this.selectedStyleId = styleId;
    this.formError = '';
  }

  isStyleSelected(styleId: string): boolean {
    return this.selectedStyleId === styleId;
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

    const style = this.selectedStyle;
    if (!style) {
      this.formError = 'Please choose a video style.';
      return;
    }

    const selected = this.selectedPackage;
    if (!selected) {
      this.formError = 'Please choose a video package.';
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
      requestType: 'MarketingVideo',
      serviceName: this.mediaService.getServiceName('MarketingVideo'),
      packageId: selected.id,
      videoStyleId: style.id,
      videoStyleName: style.name,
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
    if (!draft || draft.advertId !== this.advertId || draft.requestType !== 'MarketingVideo') {
      return;
    }

    this.selectedPackageId = draft.packageId;
    this.selectedSlotLabel = draft.preferredSlotLabel || '';
    this.holdBookingId = draft.holdBookingId ?? 0;
    this.holdExpiresOn = draft.holdExpiresOn ?? '';
    this.selectedStyleId = draft.videoStyleId;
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
