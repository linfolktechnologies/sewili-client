import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AgentReview } from './agents.service';
import { StarRatingComponent } from './star-rating.component';

/**
 * What people said, as a list.
 *
 * Shared between the agency's page and a person's, because a review of a firm
 * and a review of somebody who works there are the same kind of statement and
 * should not be presented as two different kinds of thing.
 *
 * Whoever wrote it is named and pictured. Anonymous reviews are cheap to write
 * and impossible to weigh - a name is the smallest amount of accountability
 * that makes a rating worth reading, and the page it links to shows what else
 * that person has done here.
 */
@Component({
  selector: 'app-review-list',
  standalone: true,
  imports: [CommonModule, RouterLink, StarRatingComponent],
  template: `
    <div class="rv-empty" *ngIf="!reviews?.length">
      <i class="mdi mdi-comment-text-outline"></i>
      <p>{{ emptyText }}</p>
    </div>

    <ul class="rv-list" *ngIf="reviews?.length">
      <li class="rv-item" *ngFor="let review of reviews" [class.rv-mine]="review.isMine">
        <div class="rv-head">
          <span class="rv-avatar">
            <span class="rv-initials">{{ initials(review.reviewerName) }}</span>
            <img *ngIf="review.reviewerImage" [src]="review.reviewerImage" alt=""
                 (error)="hide($event)" />
          </span>

          <div class="rv-who">
            <p class="rv-name">
              <a *ngIf="review.reviewerUserName"
                 [routerLink]="['/profile', review.reviewerUserName]">{{ review.reviewerName }}</a>
              <span *ngIf="!review.reviewerUserName">{{ review.reviewerName }}</span>

              <!-- The badge is the whole reason a stranger's star is worth
                   anything: it says these two demonstrably dealt with each
                   other through the platform. -->
              <span class="rv-verified" *ngIf="review.isVerified" title="Dealt with them through Sewili">
                <i class="mdi mdi-check-decagram"></i>Verified
              </span>

              <span class="rv-yours" *ngIf="review.isMine">Your review</span>
            </p>

            <p class="rv-meta">
              <app-star-rating [value]="review.rating" size="sm"
                               [label]="review.rating + ' out of 5'" />
              <span class="rv-date">{{ review.createdOn | date: 'mediumDate' }}</span>
            </p>
          </div>
        </div>

        <!-- Which of the two this is. On an agency's page the list mixes
             reviews of the firm with reviews of its people, and without this a
             reader cannot tell whose rating they are looking at. -->
        <p class="rv-about" *ngIf="review.aboutUserName">
          <i class="mdi mdi-account-tie-outline"></i>
          About
          <a [routerLink]="['/profile', review.aboutUserName]">{{ review.aboutFullName || review.aboutUserName }}</a>
        </p>

        <h4 class="rv-title" *ngIf="review.title">{{ review.title }}</h4>
        <p class="rv-body" *ngIf="review.comment">{{ review.comment }}</p>

        <div class="rv-actions" *ngIf="review.isMine">
          <button type="button" class="rv-link" (click)="edit.emit(review)">
            <i class="mdi mdi-pencil-outline"></i>Edit
          </button>
          <button type="button" class="rv-link rv-danger" (click)="withdraw.emit(review)">
            <i class="mdi mdi-trash-can-outline"></i>Withdraw
          </button>
        </div>
      </li>
    </ul>
  `,
  styles: [`
    .rv-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 14px; }

    .rv-item {
      background: #fff;
      border: 1px solid rgba(148, 163, 184, 0.22);
      border-radius: 16px;
      padding: 18px 20px;
      transition: border-color 0.18s ease, box-shadow 0.18s ease;
    }

    .rv-item:hover {
      border-color: rgba(59, 130, 246, 0.35);
      box-shadow: 0 10px 28px -18px rgba(15, 23, 42, 0.4);
    }

    /* The reader's own review, marked so they can find it in a long list. */
    .rv-item.rv-mine { border-color: rgba(59, 130, 246, 0.45); background: rgba(59, 130, 246, 0.03); }

    :host-context(.dark) .rv-item {
      background: #0f172a;
      border-color: rgba(148, 163, 184, 0.16);
    }

    .rv-head { display: flex; gap: 12px; align-items: flex-start; }

    .rv-avatar {
      position: relative;
      width: 44px; height: 44px;
      flex: 0 0 44px;
      border-radius: 999px;
      overflow: hidden;
      background: linear-gradient(135deg, #1d4ed8, #0f172a);
      display: grid; place-items: center;
    }

    .rv-avatar img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
    .rv-initials { color: #fff; font-weight: 600; font-size: 15px; letter-spacing: 0.03em; }

    .rv-who { min-width: 0; flex: 1; }

    .rv-name {
      margin: 0;
      display: flex; flex-wrap: wrap; align-items: center; gap: 8px;
      font-weight: 600; color: #0f172a; font-size: 15px;
    }

    :host-context(.dark) .rv-name { color: #e2e8f0; }
    .rv-name a { color: inherit; }
    .rv-name a:hover { color: #2563eb; }

    .rv-verified {
      display: inline-flex; align-items: center; gap: 3px;
      font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.04em;
      color: #059669; background: rgba(16, 185, 129, 0.12);
      padding: 2px 8px; border-radius: 999px;
    }

    .rv-yours {
      font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.04em;
      color: #2563eb; background: rgba(59, 130, 246, 0.12);
      padding: 2px 8px; border-radius: 999px;
    }

    .rv-meta {
      margin: 4px 0 0;
      display: flex; align-items: center; gap: 10px;
      font-size: 13px; color: #64748b;
    }

    .rv-about {
      margin: 12px 0 0;
      font-size: 13px; color: #475569;
      display: flex; align-items: center; gap: 5px;
    }

    .rv-about a { color: #2563eb; font-weight: 500; }
    :host-context(.dark) .rv-about { color: #94a3b8; }

    .rv-title { margin: 12px 0 0; font-size: 15px; font-weight: 600; color: #0f172a; }
    :host-context(.dark) .rv-title { color: #e2e8f0; }

    .rv-body {
      margin: 6px 0 0;
      color: #475569; font-size: 14px; line-height: 1.65;
      white-space: pre-line;
    }

    :host-context(.dark) .rv-body { color: #94a3b8; }

    .rv-actions { margin-top: 12px; display: flex; gap: 14px; }

    .rv-link {
      background: none; border: 0; padding: 0; cursor: pointer;
      display: inline-flex; align-items: center; gap: 4px;
      font-size: 13px; font-weight: 500; color: #2563eb;
    }

    .rv-link:hover { text-decoration: underline; }
    .rv-danger { color: #dc2626; }

    .rv-empty {
      text-align: center; padding: 44px 20px;
      border: 1px dashed rgba(148, 163, 184, 0.4);
      border-radius: 16px;
      color: #64748b;
    }

    .rv-empty i { font-size: 34px; opacity: 0.5; display: block; margin-bottom: 8px; }
    .rv-empty p { margin: 0; font-size: 14px; }
  `]
})
export class ReviewListComponent {
  @Input() reviews: AgentReview[] | null = [];

  @Input() emptyText = 'No reviews yet.';

  @Output() edit = new EventEmitter<AgentReview>();
  @Output() withdraw = new EventEmitter<AgentReview>();

  initials(name: string): string {
    return String(name || '')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('') || '?';
  }

  /** Hides a broken picture so the initials underneath show through. */
  hide(event: Event): void {
    const target = event.target as HTMLElement | null;

    if (target) {
      target.style.display = 'none';
    }
  }
}
