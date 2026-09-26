import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { NavbarFullComponent } from '../../components/navbar-full/navbar-full.component';
import { FooterComponent } from '../../shared/widgets/footer/footer.component';
import { SeoService } from '../../shared/services/seo.service';
import { AuthLoginService } from '../auth/auth.service';
import { TradesService } from './trades.service';

/**
 * The tradespeople's sign-in.
 *
 * Its own page, not a link to the members' one. A mason arriving at "Trades"
 * should land somewhere that is plainly about trades work - what the section
 * is for, what listing yourself gets you, and a way in - rather than on the
 * general sign-in page, where nothing on the screen says they are in the right
 * place and the only clue is the address they came from.
 *
 * What it is *not* is a second account system. The form posts to the same
 * endpoint as every other sign-in, because a tradesperson is an ordinary
 * member who also has a trades profile: they may be letting a flat and renting
 * another one at the same time. Two credential stores would mean two password
 * resets, two lockout policies and two things to get wrong, to no one's
 * benefit.
 *
 * Signing in here returns to <c>/trades/me</c> rather than to /trades. Somebody
 * who came through the tradespeople's door is a tradesperson, so they get the
 * profile form - the three-way redirect at /trades would send a new arrival
 * with no profile yet to the customer's search page, which is the one place
 * they were not trying to reach.
 *
 * Only tradespeople may sign in here. The request carries requireWorker, and
 * the server refuses anybody without the WORKER role before it issues a
 * session - so nobody is briefly signed in and then thrown out. The refusal
 * says where to go instead, because somebody who mistook this for the ordinary
 * sign-in needs the ordinary sign-in, not an error.
 */
@Component({
  selector: 'app-trade-login',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink, NavbarFullComponent, FooterComponent],
  templateUrl: './trade-login.component.html',
  styleUrl: './trade-auth.component.scss'
})
export class TradeLoginComponent implements OnInit {
  private readonly trades = inject(TradesService);
  private readonly auth = inject(AuthLoginService);
  private readonly fb = inject(FormBuilder);
  private readonly router = inject(Router);
  private readonly seo = inject(SeoService);
  private readonly toastr = inject(ToastrService);

  form!: FormGroup;
  isChecking = true;
  isSubmitting = false;
  showPassword = false;
  error = '';

  /**
   * True when the refusal was "you are not a tradesperson" rather than "that
   * password is wrong".
   *
   * They are different problems with different answers: one is a typo, the
   * other is somebody standing at the wrong door. Telling them apart is what
   * lets the page offer the ordinary sign-in instead of inviting them to try
   * the same credentials again, which would fail exactly the same way.
   */
  notATradesperson = false;

  /** Where signing in through this door leads. */
  private readonly returnUrl = '/trades/me';

  /** What the trades section offers, in the order somebody weighs them up. */
  readonly benefits = [
    {
      icon: 'mdi-magnify',
      title: 'Be found',
      text: 'Homeowners and letting managers search by trade and by town. A profile is how they find you.'
    },
    {
      icon: 'mdi-star-outline',
      title: 'Build a rating',
      text: 'The people who hire you can review you, the same way they review agents. Good work shows.'
    },
    {
      icon: 'mdi-shield-lock-outline',
      title: 'Your number stays private',
      text: 'It is encrypted, never shown on a search result, and released one at a time to people who qualify.'
    },
    {
      icon: 'mdi-home-city-outline',
      title: 'Repair work',
      text: 'Managers running tenancies on Sewili can find you when something needs fixing.'
    }
  ];

  ngOnInit(): void {
    this.seo.apply({
      title: 'Trades sign in',
      description:
        'Sign in to your Sewili trades profile — masons, electricians, plumbers, '
        + 'tilers, painters and more.',
      canonicalPath: '/trades/login'
    });

    this.form = this.fb.group({
      username: ['', Validators.required],
      password: ['', Validators.required],

      // "Do not ask for a code on this device again." Off by default: silence
      // means the challenge every time, which is the safe reading.
      rememberDevice: [false]
    });

    // A bookmark reaches this address directly, so the redirect the landing
    // page would have made is repeated here: somebody already signed in has no
    // business on a sign-in page.
    this.trades.landing().subscribe((landing) => {
      if (landing.isSignedIn) {
        this.router.navigate(['/trades', landing.isWorker ? 'me' : 'search'], { replaceUrl: true });
        return;
      }

      this.isChecking = false;
    });
  }

  submit(event: Event): void {
    event.preventDefault();

    this.form.markAllAsTouched();
    this.error = '';
    this.notATradesperson = false;

    if (this.form.invalid) {
      return;
    }

    this.auth.setPostLoginRedirectUrl(this.returnUrl);
    this.isSubmitting = true;

    // RequireWorker is what makes this page trades-only. The server checks it
    // after the password and before it issues a session, so an account that is
    // not a tradesperson is refused rather than signed in and then thrown out.
    this.auth.login({ ...this.form.value, requireWorker: true }).subscribe({
      next: (response: any) => {
        // A password alone is not a sign-in for an account with a second
        // factor. The service takes them to the code prompt; saying "welcome
        // back" here and then showing one reads as the site changing its mind.
        if (response?.mfaRequired === true) {
          this.isSubmitting = false;
          return;
        }

        this.toastr.success('Welcome back.');
      },
      error: (err: any) => {
        this.isSubmitting = false;
        this.notATradesperson = err?.status === 403;
        this.error = this.messageFor(err);
      }
    });
  }

  /** The server's own words where it gave any, so a wrong password says so. */
  private messageFor(error: any): string {
    const body = error?.error?.ResponseBody || error?.error?.responseBody || {};

    const said = String(
      body?.Content || body?.content || body?.Description || body?.description || ''
    ).trim();

    return said || 'That did not work. Check your details and try again.';
  }

  get username() {
    return this.form.get('username');
  }

  get password() {
    return this.form.get('password');
  }

  togglePassword(): void {
    this.showPassword = !this.showPassword;
  }
}
