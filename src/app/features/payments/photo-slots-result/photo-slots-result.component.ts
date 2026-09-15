import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { NavbarFullComponent } from '../../../components/navbar-full/navbar-full.component';
import { AuthLoginService } from '../../auth/auth.service';
import { PhotoSlotEntitlement, PhotoSlotsService } from '../../../shared/services/photo-slots.service';

type ResultState = 'loading' | 'paid' | 'pending' | 'cancelled' | 'error';

/**
 * Where Stripe sends a photo-slot buyer back, finished or cancelled.
 *
 * Two different people land here. A web buyer is signed in, so the purchase
 * is confirmed and they go back to the ad they were writing. A buyer from the
 * app arrives in the phone's browser, which has none of the app's session -
 * any API call would be refused - so they are handed straight back to the
 * app, which confirms the purchase itself.
 */
@Component({
  selector: 'app-photo-slots-result',
  standalone: true,
  imports: [CommonModule, NavbarFullComponent],
  templateUrl: './photo-slots-result.component.html'
})
export class PhotoSlotsResultComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthLoginService);
  private readonly photoSlots = inject(PhotoSlotsService);
  private readonly toastr = inject(ToastrService);

  isAppReturn = false;
  appLink = '';
  state: ResultState = 'loading';
  errorMessage = '';
  entitlement: PhotoSlotEntitlement | null = null;

  private purchaseId = 0;
  private sessionId = '';
  private cancelled = false;
  private returnPath = '/';

  ngOnInit(): void {
    const query = this.route.snapshot.queryParamMap;

    this.purchaseId = Number(query.get('purchase') || 0) || 0;
    this.sessionId = String(query.get('session_id') || '').trim();
    this.cancelled = query.get('cancelled') === '1';
    this.returnPath = PhotoSlotsResultComponent.safeReturnPath(query.get('return'));

    if (query.get('app') === '1') {
      this.isAppReturn = true;
      this.appLink = `sewili://photo-slots?purchase=${encodeURIComponent(String(this.purchaseId))}`
        + `&status=${this.cancelled ? 'cancelled' : 'paid'}`;
      this.openApp();
      return;
    }

    if (!this.auth.loggedIn()) {
      this.router.navigate(['/auth/login'], {
        queryParams: { returnUrl: this.router.url }
      });
      return;
    }

    this.confirm();
  }

  /** Also the button, for a browser that ignored the automatic redirect. */
  openApp(): void {
    window.location.href = this.appLink;
  }

  confirm(): void {
    if (this.purchaseId <= 0) {
      this.state = this.cancelled ? 'cancelled' : 'error';
      this.errorMessage = 'No purchase reference came back from the payment page.';
      return;
    }

    this.state = 'loading';
    this.errorMessage = '';

    this.photoSlots.confirm(this.purchaseId, this.sessionId).subscribe({
      next: (result) => {
        if (!result) {
          this.state = 'error';
          this.errorMessage = 'That purchase could not be found.';
          return;
        }

        this.entitlement = result.entitlement;

        if (result.status === 'paid') {
          this.state = 'paid';
          const total = result.entitlement?.totalSlots;
          this.toastr.success(total
            ? `Payment received. This ad now has ${total} photo slots.`
            : 'Payment received. Your extra photo slots are ready.');
          this.goBack();
          return;
        }

        // A checkout left on the cancel button is not paid, whatever state
        // the session is still in on Stripe's side.
        if (result.status === 'cancelled' || this.cancelled) {
          this.state = 'cancelled';
          this.toastr.info('Payment cancelled. Nothing was charged.');
          this.goBack();
          return;
        }

        this.state = 'pending';
      },
      error: (error) => {
        this.state = 'error';
        this.errorMessage = String(error?.message || '').trim()
          || 'The payment could not be confirmed.';
      }
    });
  }

  goBack(): void {
    this.router.navigateByUrl(this.returnPath, { replaceUrl: true });
  }

  /**
   * Only a path on this site. The value comes back through Stripe in the URL,
   * so anything that could send the person elsewhere - "//host", "/\host", a
   * full URL - is replaced with the home page.
   */
  private static safeReturnPath(raw: string | null): string {
    const value = String(raw ?? '').trim();

    return value.startsWith('/') && !value.startsWith('//') && !value.startsWith('/\\')
      ? value
      : '/';
  }
}
