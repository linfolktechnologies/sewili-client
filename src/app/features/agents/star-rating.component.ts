import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output } from '@angular/core';

/**
 * Stars, read-only or to be picked.
 *
 * One component for both because they have to look like the same thing: a
 * reader who sees four gold stars on a card and then a different-shaped row of
 * four in the form has no reason to believe they mean the same. The only
 * visible difference is that an interactive one responds to a cursor.
 *
 * Half stars are drawn but never picked. An average of 4.3 is a real fact
 * about a set of whole-star opinions; letting somebody award 4.3 is false
 * precision about a single one.
 */
@Component({
  selector: 'app-star-rating',
  standalone: true,
  imports: [CommonModule],
  template: `
    <span class="sr-stars"
          [class.sr-interactive]="interactive"
          [class.sr-sm]="size === 'sm'"
          [class.sr-lg]="size === 'lg'"
          [attr.role]="interactive ? 'radiogroup' : 'img'"
          [attr.aria-label]="interactive ? null : label">

      <ng-container *ngFor="let star of stars; let i = index">
        <button *ngIf="interactive"
                type="button"
                class="sr-star sr-button"
                role="radio"
                [attr.aria-checked]="value === i + 1"
                [attr.aria-label]="(i + 1) + ' star' + (i === 0 ? '' : 's')"
                [class.sr-on]="picked >= i + 1"
                (mouseenter)="hover = i + 1"
                (mouseleave)="hover = 0"
                (focus)="hover = i + 1"
                (blur)="hover = 0"
                (click)="pick(i + 1)">
          <i class="mdi mdi-star"></i>
        </button>

        <span *ngIf="!interactive" class="sr-star">
          <i class="mdi"
             [class.mdi-star]="fill(i) === 'full'"
             [class.mdi-star-half-full]="fill(i) === 'half'"
             [class.mdi-star-outline]="fill(i) === 'empty'"
             [class.sr-on]="fill(i) !== 'empty'"></i>
        </span>
      </ng-container>
    </span>
  `,
  styles: [`
    .sr-stars {
      display: inline-flex;
      align-items: center;
      gap: 2px;
      line-height: 1;
      color: #f59e0b;
      font-size: 16px;
    }

    .sr-stars.sr-sm { font-size: 13px; }
    .sr-stars.sr-lg { font-size: 22px; gap: 4px; }

    .sr-star {
      display: inline-flex;
      color: rgba(100, 116, 139, 0.35);
    }

    .sr-star .sr-on,
    .sr-star.sr-on { color: #f59e0b; }

    :host-context(.dark) .sr-star { color: rgba(148, 163, 184, 0.35); }

    /* A hit area a thumb can find. The icon is 16px; the button is not. */
    .sr-button {
      background: none;
      border: 0;
      padding: 2px 3px;
      cursor: pointer;
      transition: transform 0.12s ease, color 0.12s ease;
    }

    .sr-button:hover { transform: scale(1.15); }

    .sr-button:focus-visible {
      outline: 2px solid rgba(59, 130, 246, 0.7);
      outline-offset: 2px;
      border-radius: 4px;
    }
  `]
})
export class StarRatingComponent {
  /** The rating. Fractional when shown, whole when picked. */
  @Input() value: number | null = 0;

  @Input() interactive = false;

  @Input() size: 'sm' | 'md' | 'lg' = 'md';

  /** What a screen reader hears in place of the stars. */
  @Input() label = '';

  @Output() valueChange = new EventEmitter<number>();

  readonly stars = [0, 1, 2, 3, 4];

  hover = 0;

  /** What the interactive row is showing: the cursor's star, or the chosen one. */
  get picked(): number {
    return this.hover || (this.value ?? 0);
  }

  pick(rating: number): void {
    this.value = rating;
    this.valueChange.emit(rating);
  }

  /**
   * How much of star `index` is filled.
   *
   * Rounded to the nearest half so 4.3 draws four and a half rather than four
   * and a sliver - a sliver reads as a rendering fault, not as a rating.
   */
  fill(index: number): 'full' | 'half' | 'empty' {
    const value = Math.round((this.value ?? 0) * 2) / 2;
    const position = index + 1;

    if (value >= position) {
      return 'full';
    }

    return value >= position - 0.5 ? 'half' : 'empty';
  }
}
