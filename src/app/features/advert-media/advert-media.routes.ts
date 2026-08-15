import { Routes } from '@angular/router';
import { MediaSelectComponent } from './media-select/media-select.component';
import { Media360RequestComponent } from './media-360-request/media-360-request.component';
import { MarketingVideoRequestComponent } from './marketing-video-request/marketing-video-request.component';
import { MediaCheckoutComponent } from './media-checkout/media-checkout.component';
import { PaymentResultComponent } from './payment-result/payment-result.component';

export const ADVERT_MEDIA_ROUTES: Routes = [
  { path: 'select/:advertId', component: MediaSelectComponent },
  { path: '360/:advertId', component: Media360RequestComponent },
  { path: 'video/:advertId', component: MarketingVideoRequestComponent },
  { path: 'checkout/:advertId', component: MediaCheckoutComponent },

  // Stripe returns the buyer to these two.
  { path: 'payment/success', component: PaymentResultComponent, data: { outcome: 'success' } },
  { path: 'payment/cancelled', component: PaymentResultComponent, data: { outcome: 'cancelled' } },
];
