import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { environment } from '../../../environments/environment';
import { TranslatePipe } from '../../shared/i18n/translate.pipe';

interface StoreLink {
  store: 'apple' | 'google';
  /** The small line above the store name - "Download on the", "Get it on". */
  eyebrowKey: string;
  nameKey: string;
  url: string;
}

/**
 * The mobile apps, on the homepage.
 *
 * The store links come from the environment and are empty until the apps are
 * published. Until then each button reads "Coming soon" and is not a link at
 * all - a button that goes nowhere, or to a store page that does not exist,
 * teaches people that the site's buttons cannot be trusted. Setting the URL is
 * the whole launch: the button becomes a real link with no change here.
 *
 * The phone on the right is an illustration of the app, not a screenshot of
 * it, and deliberately carries no ratings, download counts or reviews. There
 * are none yet, and a made-up figure on a homepage is a claim.
 */
@Component({
  selector: 'app-download',
  standalone: true,
  imports: [CommonModule, TranslatePipe],
  templateUrl: './app-download.component.html',
  styleUrl: './app-download.component.scss'
})
export class AppDownloadComponent {
  readonly stores: StoreLink[] = [
    {
      store: 'apple',
      eyebrowKey: 'home.app.downloadOn',
      nameKey: 'home.app.appStore',
      url: String((environment as any).appStoreUrl ?? '').trim()
    },
    {
      store: 'google',
      eyebrowKey: 'home.app.getItOn',
      nameKey: 'home.app.googlePlay',
      url: String((environment as any).playStoreUrl ?? '').trim()
    }
  ];

  readonly features = [
    { icon: 'bell', titleKey: 'home.app.alertsTitle', bodyKey: 'home.app.alertsBody' },
    { icon: 'chat', titleKey: 'home.app.chatTitle', bodyKey: 'home.app.chatBody' },
    { icon: 'calendar', titleKey: 'home.app.viewingsTitle', bodyKey: 'home.app.viewingsBody' }
  ];

  /** Whether either app is out yet, which decides the eyebrow line. */
  get anyPublished(): boolean {
    return this.stores.some((store) => !!store.url);
  }
}
