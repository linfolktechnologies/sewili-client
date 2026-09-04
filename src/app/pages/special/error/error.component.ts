import { CommonModule, Location } from '@angular/common';
import { Component, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '../../../shared/i18n/translate.pipe';

/**
 * 404. Also the wildcard route, so it is what an unknown address lands on.
 *
 * Before there was a wildcard, a mistyped URL matched no route at all: Angular
 * logged an error and left the person on whatever page they were on with the
 * address bar changed under them.
 */
@Component({
  selector: 'app-error',
  standalone: true,
  imports: [CommonModule, RouterLink, TranslatePipe],
  templateUrl: './error.component.html',
  styleUrl: './error.component.scss'
})
export class ErrorComponent {
  private readonly location = inject(Location);
  private readonly router = inject(Router);

  /** What they asked for, for a bug report or a typo they can spot themselves. */
  readonly attemptedUrl = this.router.url;

  /**
   * The previous page, or home when there isn't one.
   *
   * A person who arrived here by pasting a bad link has no history to go back
   * to, and a Back button that does nothing is worse than one that isn't there.
   */
  goBack(): void {
    if (typeof history !== 'undefined' && history.length > 1) {
      this.location.back();
      return;
    }

    this.router.navigateByUrl('/');
  }
}
