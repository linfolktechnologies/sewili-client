import { CommonModule } from '@angular/common';
import { Component, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '../../../shared/i18n/translate.pipe';

/**
 * 500. Something on our side failed.
 *
 * The one status of the three where the visitor did nothing wrong and there is
 * nothing for them to correct, so the page says so plainly and leads with Try
 * again - a server fault is very often transient, and reloading is the fix
 * often enough to be the first thing offered.
 */
@Component({
  selector: 'app-server-error',
  standalone: true,
  imports: [CommonModule, RouterLink, TranslatePipe],
  templateUrl: './server-error.component.html',
  styleUrl: './server-error.component.scss'
})
export class ServerErrorComponent {
  private readonly router = inject(Router);

  /**
   * Roughly when it happened, so somebody reporting it can be matched to a log
   * line. Local time, because that is what they will read off their own clock.
   */
  readonly occurredAt = new Date().toLocaleString();

  /**
   * A full reload rather than a router navigation.
   *
   * Whatever failed may have left a service or a cached response in a bad
   * state, and re-rendering the same broken application would simply fail
   * again. Starting the app over is what "try again" has to mean here.
   */
  retry(): void {
    if (typeof window !== 'undefined') {
      window.location.reload();
      return;
    }

    this.router.navigateByUrl('/');
  }
}
