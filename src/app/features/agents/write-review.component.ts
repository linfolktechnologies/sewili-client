import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { NavbarFullComponent } from '../../components/navbar-full/navbar-full.component';
import { FooterComponent } from '../../shared/widgets/footer/footer.component';
import { SeoService } from '../../shared/services/seo.service';
import { AgentProfile, AgentStaff, AgentsService, ReviewEligibility } from './agents.service';
import { StarRatingComponent } from './star-rating.component';

/** The words beside each star, so a number has a meaning attached. */
const RATING_WORDS: Record<number, string> = {
  1: 'Poor',
  2: 'Below expectations',
  3: 'Fair',
  4: 'Good',
  5: 'Excellent'
};

/**
 * Writing a review, of an agency or of one of its agents.
 *
 * A page rather than a modal. A review is a few paragraphs somebody is being
 * asked to think about, and a dialog that closes on a stray click is the wrong
 * container for that - besides which, a page has an address, so "review this
 * agency" can be a link in an email after a sale.
 *
 * The same form serves both subjects. The only difference is who it names at
 * the top and which field the server gets, because a review of a firm and a
 * review of a person are the same kind of statement.
 *
 * Whether the caller may write at all is the server's answer, not this page's.
 * Somebody who works for an agency may not review one, and that fact lives in
 * a membership table the browser cannot see.
 */
@Component({
  selector: 'app-write-review',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    NavbarFullComponent,
    FooterComponent,
    StarRatingComponent
  ],
  templateUrl: './write-review.component.html',
  styleUrl: './write-review.component.scss'
})
export class WriteReviewComponent implements OnInit {
  private readonly agents = inject(AgentsService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly seo = inject(SeoService);
  private readonly toast = inject(ToastrService);

  profile: AgentProfile | null = null;
  isLoading = true;
  isSaving = false;

  code = '';

  /** Set when reviewing one person rather than the firm. */
  staffUserName = '';
  member: AgentStaff | null = null;

  rating = 0;
  title = '';
  comment = '';

  submitted = false;

  readonly maxComment = 2000;

  ngOnInit(): void {
    this.seo.noIndex('Write a review');

    this.route.paramMap.subscribe((params) => {
      this.code = params.get('agentCode') ?? '';
      this.staffUserName = params.get('userName') ?? '';
      this.load();
    });
  }

  private load(): void {
    this.isLoading = true;

    this.agents.detail(this.code).subscribe((profile) => {
      this.profile = profile;
      this.isLoading = false;

      if (!profile) {
        return;
      }

      this.member = this.staffUserName
        ? profile.staff.find((s) => s.userName.toLowerCase() === this.staffUserName.toLowerCase()) ?? null
        : null;

      this.prefill();
    });
  }

  /**
   * Fills the form with what they wrote last time, when they wrote one.
   *
   * Reviewing twice is editing, not writing again - the server upserts, so a
   * blank form would silently replace a paragraph they still meant with
   * whatever they typed in a hurry.
   *
   * Taken from the eligibility rather than found in the review list, because
   * the list is paged: somebody whose review has slipped to page three would
   * get the blank form this exists to prevent.
   *
   * A review of one of the agents needs its own lookup - the agency's
   * eligibility answers "may you review the firm", which is a different
   * question and a different review.
   */
  private prefill(): void {
    if (!this.isAboutStaff) {
      this.apply(this.profile?.eligibility);

      return;
    }

    this.agents.staffReviews(this.staffUserName, 1, 1).subscribe((page) => {
      if (!page) {
        return;
      }

      // The person's own eligibility replaces the agency's, so the form knows
      // whether it is writing or editing the review it just loaded.
      if (this.profile) {
        this.profile.eligibility = page.eligibility;
      }

      this.apply(page.eligibility);
    });
  }

  private apply(eligibility: ReviewEligibility | undefined | null): void {
    if (!eligibility?.existingReviewId) {
      return;
    }

    this.rating = eligibility.existingRating ?? 0;
    this.title = eligibility.existingTitle ?? '';
    this.comment = eligibility.existingComment ?? '';
  }

  get isAboutStaff(): boolean {
    return this.staffUserName.length > 0;
  }

  get subjectName(): string {
    if (this.isAboutStaff) {
      return this.member?.fullName || this.staffUserName;
    }

    return this.profile?.agency?.name ?? '';
  }

  get subjectImage(): string | null {
    return this.isAboutStaff
      ? this.member?.profileImage ?? null
      : this.profile?.agency?.logoImage ?? null;
  }

  get ratingWord(): string {
    return RATING_WORDS[this.rating] ?? '';
  }

  get isEditing(): boolean {
    return !!this.profile?.eligibility?.existingReviewId;
  }

  /**
   * Whether the form should be drawn at all.
   *
   * The person is stopped here rather than at the submit button: a page that
   * lets somebody write four paragraphs and then refuses them has wasted their
   * time to be tidy about a check it could have made first.
   */
  get canReview(): boolean {
    return this.profile?.eligibility?.canReview === true;
  }

  get blockedReason(): string {
    const reason = this.profile?.eligibility?.reason ?? '';

    switch (reason) {
      case 'signedOut':
        return 'Sign in to write a review.';
      case 'agencyStaff':
        return 'Agency staff cannot review agencies or their agents. '
          + 'Ratings are written by the people an agency worked for.';
      case 'self':
        return 'You cannot review yourself.';
      default:
        return '';
    }
  }

  get returnUrl(): string {
    return `/agents/${this.code}`;
  }

  get commentLeft(): number {
    return this.maxComment - (this.comment?.length ?? 0);
  }

  submit(): void {
    this.submitted = true;

    if (this.rating < 1) {
      return;
    }

    if (this.isSaving) {
      return;
    }

    this.isSaving = true;

    this.agents
      .save({
        agentCode: this.isAboutStaff ? null : this.code,
        revieweeUserName: this.isAboutStaff ? this.staffUserName : null,
        rating: this.rating,
        title: this.title,
        comment: this.comment
      })
      .subscribe({
        next: () => {
          this.isSaving = false;
          this.toast.success(this.isEditing ? 'Your review was updated' : 'Thanks for your review');
          this.router.navigate(['/agents', this.code]);
        },
        error: (error) => {
          this.isSaving = false;

          // The server's own words. It knows why it refused - staff, a
          // duplicate, a subject that cannot be reviewed - and inventing a
          // generic message here would throw that away.
          const description =
            error?.error?.responseBody?.description
            ?? error?.error?.ResponseBody?.Description
            ?? 'Could not save your review';

          this.toast.error(description);
        }
      });
  }

  initials(name: string): string {
    return String(name || '')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('') || '?';
  }

  hide(event: Event): void {
    const target = event.target as HTMLElement | null;

    if (target) {
      target.style.display = 'none';
    }
  }
}
