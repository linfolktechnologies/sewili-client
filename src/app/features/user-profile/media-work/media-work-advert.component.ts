import { CommonModule } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '../../../shared/i18n/translate.pipe';
import { advertRoute } from '../../../shared/routing/advert-link';
import { MediaWorkAdvert, MediaWorkOrder, MediaWorkService } from './media-work.service';

/**
 * One advert as a videographer opens it from a job.
 *
 * Everything about the advert is shown and locked; the video link and the 360
 * tour link are the only fields that can be changed. The server enforces the
 * same: its save reads nothing else.
 */
@Component({
  selector: 'app-media-work-advert',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, TranslatePipe],
  templateUrl: './media-work-advert.component.html'
})
export class MediaWorkAdvertComponent implements OnInit {
  advertId = 0;
  advert: MediaWorkAdvert | null = null;
  loading = false;
  loadFailed = false;

  video = '';
  tour = '';
  tourPreview: SafeResourceUrl | null = null;
  tourErrorKey: string | null = null;
  videoInvalid = false;

  saving = false;
  saveError = '';
  saved = false;

  constructor(
    private route: ActivatedRoute,
    private work: MediaWorkService,
    private sanitizer: DomSanitizer,
    private router: Router
  ) { }

  /** The agency dashboard and the personal account both mount these pages. */
  get base(): string {
    return this.router.url.startsWith('/agent') ? '/agent/media-work' : '/user-profile/media-work';
  }

  ngOnInit(): void {
    this.route.paramMap.subscribe((params) => {
      this.advertId = Number(params.get('advertId')) || 0;
      this.load();
    });
  }

  load(): void {
    this.loadFailed = false;

    if (this.advertId <= 0) {
      this.loadFailed = true;
      return;
    }

    this.loading = true;

    this.work.advert(this.advertId).subscribe({
      next: (advert) => {
        this.loading = false;
        if (!advert) {
          this.loadFailed = true;
          return;
        }
        this.show(advert);
      },
      error: () => {
        this.loading = false;
        this.advert = null;
        this.loadFailed = true;
      }
    });
  }

  get dirty(): boolean {
    return !!this.advert && (
      this.video.trim() !== (this.advert.featuredVideoUrl ?? '').trim()
      || this.tour.trim() !== (this.advert.virtualTourUrl ?? '').trim());
  }

  get canSave(): boolean {
    return this.dirty && !this.saving && !this.tourErrorKey && !this.videoInvalid;
  }

  onTourChange(): void {
    this.saved = false;
    const { src, errorKey } = MediaWorkService.tourSource(this.tour);
    this.tourErrorKey = errorKey;
    this.tourPreview = src ? this.sanitizer.bypassSecurityTrustResourceUrl(src) : null;
  }

  onVideoChange(): void {
    this.saved = false;
    this.videoInvalid = !MediaWorkService.videoLinksValid(this.video);
  }

  save(): void {
    if (!this.canSave || !this.advert) {
      return;
    }

    this.saving = true;
    this.saveError = '';
    this.saved = false;

    this.work.saveLinks(this.advert.advertId, this.video, this.tour).subscribe({
      next: (advert) => {
        this.saving = false;
        this.show(advert);
        this.saved = true;
      },
      error: (error) => {
        this.saving = false;
        this.saveError = error?.message || '';
      }
    });
  }

  discard(): void {
    if (this.advert) {
      this.show(this.advert);
    }
  }

  get publicRoute(): any[] | null {
    return this.advert ? advertRoute({ advertCode: this.advert.advertCode, id: this.advert.advertId }) : null;
  }

  isTour(order: MediaWorkOrder): boolean {
    return MediaWorkService.isTour(order.requestType);
  }

  price(advert: MediaWorkAdvert): string {
    const format = (value: number) => `LKR ${Number(value || 0).toLocaleString('en-LK')}`;
    return advert.maximumPrice && advert.maximumPrice > advert.minimumPrice
      ? `${format(advert.minimumPrice)} - ${format(advert.maximumPrice)}`
      : format(advert.minimumPrice);
  }

  value(input: unknown): string {
    return input === null || input === undefined || input === '' ? '-' : String(input);
  }

  /** "ApartmentUnit" reads as "Apartment unit". */
  words(input: string | null | undefined): string {
    if (!input) {
      return '-';
    }

    const spaced = input.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
    return spaced.charAt(0).toUpperCase() + spaced.slice(1);
  }

  hideImage(event: Event): void {
    (event.target as HTMLElement).style.display = 'none';
  }

  private show(advert: MediaWorkAdvert): void {
    this.advert = advert;
    this.video = advert.featuredVideoUrl ?? '';
    this.tour = advert.virtualTourUrl ?? '';
    this.videoInvalid = false;
    this.onTourChange();
  }
}
