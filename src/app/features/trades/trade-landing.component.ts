import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { Router } from '@angular/router';
import { TradesService } from './trades.service';

/**
 * The door into the trades section.
 *
 * Draws nothing worth looking at: it asks the server where this visitor
 * belongs and replaces itself with that page. Three answers, and each one is
 * somebody different arriving at the same menu item:
 *
 *   - a tradesperson goes to their own profile, because that is what "Trades"
 *     means to them - their listing, their reviews, their availability;
 *   - anybody else signed in goes to the directory, because to them it means
 *     finding an electrician;
 *   - a signed-out visitor goes to the tradespeople's own sign-in - not the
 *     members' one - which also offers the directory for people who only want
 *     to look.
 *
 * `replaceUrl` so the back button leaves the section rather than landing here
 * and bouncing forward again - a redirect in the history is a trap.
 *
 * The spinner is deliberate rather than a blank screen. The decision needs one
 * round trip, and on a slow connection an empty page for half a second reads
 * as a broken link.
 */
@Component({
  selector: 'app-trade-landing',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="tl-wait" role="status" aria-live="polite">
      <span class="tl-spinner" aria-hidden="true"></span>
      <p>Opening Trades…</p>
    </div>
  `,
  styles: [`
    .tl-wait {
      min-height: 60vh;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 14px;
      color: #64748b;
      font-size: 14px;
    }

    .tl-spinner {
      width: 30px;
      height: 30px;
      border-radius: 50%;
      border: 3px solid rgba(29, 78, 216, 0.18);
      border-top-color: #1d4ed8;
      animation: tl-spin 0.8s linear infinite;
    }

    @keyframes tl-spin {
      to { transform: rotate(360deg); }
    }

    @media (prefers-reduced-motion: reduce) {
      .tl-spinner { animation-duration: 3s; }
    }
  `]
})
export class TradeLandingComponent implements OnInit {
  private readonly trades = inject(TradesService);
  private readonly router = inject(Router);

  ngOnInit(): void {
    this.trades.landing().subscribe((landing) => {
      if (!landing.isSignedIn) {
        this.router.navigate(['/trades', 'login'], { replaceUrl: true });
        return;
      }

      // Their own page, listed or not. Somebody who has unlisted themselves
      // still needs the screen that would list them again.
      if (landing.isWorker) {
        this.router.navigate(['/trades', 'me'], { replaceUrl: true });
        return;
      }

      this.router.navigate(['/trades', 'search'], { replaceUrl: true });
    });
  }
}
