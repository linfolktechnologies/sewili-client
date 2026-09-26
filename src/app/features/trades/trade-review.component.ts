import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { NavbarFullComponent } from '../../components/navbar-full/navbar-full.component';
import { FooterComponent } from '../../shared/widgets/footer/footer.component';
import { SeoService } from '../../shared/services/seo.service';
import { AgentsService } from '../agents/agents.service';
import { TradeProfileDetail, TradesService } from './trades.service';

/**
 * Writing a review of a tradesperson.
 *
 * Its own page rather than the agency one with a different parameter, because
 * that page is built around an agency: it loads the firm first and gives up
 * when there is not one, which is every independent tradesperson on the site.
 *
 * The review itself goes through the same endpoint and lands in the same
 * table as a review of an agency's staff - a review of a person is a review of
 * a person, whoever they work for - so the rating a tradesperson carries is
 * the same kind of thing an agent carries, and is computed the same way.
 *
 * Its own address rather than a dialog, so "review the electrician who came
 * out" can be a link in an email afterwards.
 */
@Component({
  selector: 'app-trade-review',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    NavbarFullComponent,
    FooterComponent
  ],
  templateUrl: './trade-review.component.html',
  styleUrl: './trade-review.component.scss'
})
export class TradeReviewComponent implements OnInit {
  private readonly trades = inject(TradesService);
  private readonly agents = inject(AgentsService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly seo = inject(SeoService);
  private readonly toastr = inject(ToastrService);

  profile: TradeProfileDetail | null = null;
  isLoading = true;
  isSaving = false;
  notFound = false;

  rating = 0;
  title = '';
  comment = '';
  error = '';

  private tradeCode = '';

  ngOnInit(): void {
    this.seo.noIndex('Write a review');

    this.route.paramMap.subscribe((params) => {
      this.tradeCode = params.get('tradeCode') ?? '';
      this.load();
    });
  }

  private load(): void {
    this.isLoading = true;

    this.trades.detail(this.tradeCode).subscribe((profile) => {
      this.profile = profile;
      this.notFound = !profile;
      this.isLoading = false;

      // Reviewing twice is editing, not writing again - the server replaces
      // rather than adds - so a blank form would silently overwrite a
      // paragraph they still meant with whatever they type in a hurry.
      const existing = profile?.eligibility;

      if (existing?.existingReviewId) {
        this.rating = existing.existingRating ?? 0;
        this.title = existing.existingTitle ?? '';
        this.comment = existing.existingComment ?? '';
      }
    });
  }

  get worker() {
    return this.profile?.worker ?? null;
  }

  get isEdit(): boolean {
    return !!this.profile?.eligibility?.existingReviewId;
  }

  /** Why the form is not being offered, in the words the page should print. */
  get refusal(): string {
    const reason = this.profile?.eligibility?.reason ?? '';

    if (this.profile?.eligibility?.canReview) {
      return '';
    }

    switch (reason) {
      case 'signedOut':
        return 'Please sign in to write a review.';
      case 'self':
        return 'This is your own profile.';
      case 'tradeStaff':
        return 'Tradespeople cannot review other tradespeople.';
      default:
        return 'You cannot review this tradesperson.';
    }
  }

  setRating(value: number): void {
    this.rating = value;
    this.error = '';
  }

  save(): void {
    if (!this.worker?.userName) {
      this.error = 'This tradesperson cannot be reviewed.';
      return;
    }

    if (this.rating < 1 || this.rating > 5) {
      this.error = 'Choose a rating from one to five stars.';
      return;
    }

    this.isSaving = true;
    this.error = '';

    this.agents
      .save({
        revieweeUserName: this.worker.userName,
        rating: this.rating,
        title: this.title.trim() || null,
        comment: this.comment.trim() || null
      })
      .subscribe({
        next: () => {
          this.isSaving = false;
          this.toastr.success(this.isEdit ? 'Your review was updated.' : 'Thanks for your review.');
          this.router.navigate(['/trades', this.tradeCode]);
        },
        error: (err) => {
          this.isSaving = false;
          this.error =
            err?.error?.responseBody?.description || 'Your review could not be saved.';
        }
      });
  }

  initials(name: string): string {
    return (
      String(name || '')
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase() ?? '')
        .join('') || '?'
    );
  }

  hide(event: Event): void {
    const target = event.target as HTMLElement | null;

    if (target) {
      target.style.display = 'none';
    }
  }
}
