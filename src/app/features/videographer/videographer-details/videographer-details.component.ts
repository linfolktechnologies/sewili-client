import { CommonModule } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { NavbarFullComponent } from '../../../components/navbar-full/navbar-full.component';
import { FooterComponent } from '../../../components/footer/footer.component';
import { PaymentService, VideographerProfile } from '../../../shared/services/payment.service';

/**
 * One videographer's public page: their score, the reviews behind it, and the
 * form - but only for somebody who is owed one.
 *
 * Whether the form appears is the API's answer, not this component's guess. It
 * reports the single completed shoot the reader has not yet written about, so
 * the page cannot offer a form that the save is going to refuse.
 */
@Component({
  selector: 'app-videographer-details',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, NavbarFullComponent, FooterComponent],
  templateUrl: './videographer-details.component.html',
  styleUrl: './videographer-details.component.scss'
})
export class VideographerDetailsComponent implements OnInit {
  profile: VideographerProfile | null = null;
  isLoading = true;
  loadError = '';

  /** The form, shown only when the API says a booking is waiting on one. */
  draft = { rating: 0, title: '', comment: '' };
  isSaving = false;
  saveError = '';
  notice = '';

  readonly starValues = [1, 2, 3, 4, 5];

  constructor(
    private route: ActivatedRoute,
    private paymentService: PaymentService
  ) { }

  ngOnInit(): void {
    const id = Number(this.route.snapshot.paramMap.get('id'));

    if (!Number.isFinite(id) || id <= 0) {
      this.loadError = 'That videographer could not be found.';
      this.isLoading = false;
      return;
    }

    this.load(id);
  }

  private load(id: number): void {
    this.isLoading = true;

    this.paymentService.getVideographer(id).subscribe({
      next: (profile) => {
        this.profile = profile;
        this.isLoading = false;

        if (!profile) {
          this.loadError = 'That videographer could not be found.';
        }
      },
      error: () => {
        this.loadError = 'That videographer could not be loaded.';
        this.isLoading = false;
      }
    });
  }

  /** Whole stars for the headline score. */
  stars(rating: number): number[] {
    const filled = Math.round(rating);
    return [1, 2, 3, 4, 5].map((star) => (star <= filled ? 1 : 0));
  }

  /**
   * How wide a bar in the distribution should be.
   *
   * Against the largest bucket rather than the total, so a spread of 3/2/1 is
   * legible instead of three slivers.
   */
  barWidth(star: number): number {
    const counts = this.profile?.ratingBreakdown ?? [];
    const largest = Math.max(1, ...counts);

    return Math.round(((counts[star - 1] ?? 0) / largest) * 100);
  }

  countFor(star: number): number {
    return this.profile?.ratingBreakdown?.[star - 1] ?? 0;
  }

  setRating(value: number): void {
    this.draft.rating = value;
  }

  submitReview(): void {
    const bookingId = this.profile?.reviewableBookingId;

    if (!bookingId || this.draft.rating < 1) {
      this.saveError = 'Please choose a rating from 1 to 5.';
      return;
    }

    this.isSaving = true;
    this.saveError = '';
    this.notice = '';

    this.paymentService.submitVideographerReview({
      mediaBookingId: bookingId,
      rating: this.draft.rating,
      title: this.draft.title,
      comment: this.draft.comment
    }).subscribe({
      next: () => {
        this.isSaving = false;
        this.notice = 'Thank you. Your review has been posted.';
        this.draft = { rating: 0, title: '', comment: '' };

        // Reloaded rather than patched in: posting changes the average, the
        // distribution and whether the form should still be here, and guessing
        // all three on the client is how they drift from the server.
        if (this.profile) {
          this.load(this.profile.userId);
        }
      },
      error: (error) => {
        this.isSaving = false;
        this.saveError = error?.message || 'Your review could not be saved.';
      }
    });
  }
}
