import { Component, OnInit, PLATFORM_ID, inject } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { NavigationCancel, NavigationEnd, NavigationError, Router, RouterOutlet } from '@angular/router';
import { filter, take } from 'rxjs';
import { DialogComponent } from './shared/widgets/dialog/dialog.component';
import { UpgradePromptComponent } from './shared/widgets/upgrade-prompt/upgrade-prompt.component';
import { MfaReminderComponent } from './shared/widgets/mfa-reminder/mfa-reminder.component';
import { UnfinishedAdAlertComponent } from './shared/widgets/unfinished-ad-alert/unfinished-ad-alert.component';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [
    CommonModule,
    RouterOutlet,
    DialogComponent,
    UpgradePromptComponent,
    MfaReminderComponent,
    UnfinishedAdAlertComponent
  ],
  templateUrl: './app.component.html',
  styleUrl: './app.component.scss'
})
export class AppComponent implements OnInit {
  private readonly router = inject(Router);
  private readonly platformId = inject(PLATFORM_ID);
  private splashLifted = false;

  /** The longest the screen waits for stylesheets once the page is ready. */
  private static readonly STYLESHEET_WAIT_MS = 2500;

  ngOnInit(): void {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }

    // Already there, if the first navigation beat this subscription.
    if (this.router.navigated) {
      this.liftSplash();
      return;
    }

    // The first page has rendered - or failed to, which is better shown than
    // hidden behind an animation.
    this.router.events
      .pipe(
        filter((e) => e instanceof NavigationEnd || e instanceof NavigationError),
        take(1)
      )
      .subscribe(() => this.liftSplash());

    // A guard that redirects cancels the first navigation and starts another.
    // Give the redirect a moment to land, so the screen never lifts onto a
    // blank page; if nothing follows, lift it anyway.
    this.router.events
      .pipe(
        filter((e) => e instanceof NavigationCancel),
        take(1)
      )
      .subscribe(() => window.setTimeout(() => this.liftSplash(), 1500));
  }

  /**
   * Fades the loading screen out from index.html.
   *
   * Waits for the stylesheets that no longer block the first paint, so the
   * page it reveals already has its icons and fonts, and for two frames, so
   * the first page has actually been painted underneath before it fades.
   */
  private liftSplash(): void {
    if (this.splashLifted) {
      return;
    }

    this.splashLifted = true;

    const splash = document.getElementById('app-splash');

    if (!splash) {
      return;
    }

    Promise.race([
      AppComponent.asyncStylesheetsLoaded(),
      new Promise((resolve) => window.setTimeout(resolve, AppComponent.STYLESHEET_WAIT_MS))
    ]).then(() => {
      requestAnimationFrame(() => requestAnimationFrame(() => {
        window.clearTimeout((window as any).__sewiliSplashTimer);
        splash.classList.add('splash-done');
        window.setTimeout(() => splash.remove(), 450);
      }));
    });
  }

  private static asyncStylesheetsLoaded(): Promise<unknown> {
    const links = Array.from(document.querySelectorAll<HTMLLinkElement>('link[data-async-css]'));

    return Promise.all(links.map((link) => link.sheet
      ? Promise.resolve()
      : new Promise<void>((resolve) => {
          link.addEventListener('load', () => resolve(), { once: true });
          link.addEventListener('error', () => resolve(), { once: true });
        })));
  }
}
