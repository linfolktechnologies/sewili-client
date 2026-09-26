import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import {
  AbstractControl,
  FormBuilder,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
  Validators
} from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { NavbarFullComponent } from '../../components/navbar-full/navbar-full.component';
import { FooterComponent } from '../../shared/widgets/footer/footer.component';
import { SeoService } from '../../shared/services/seo.service';
import { AuthLoginService } from '../auth/auth.service';
import { TRADE_DRAFT_KEY, TradeSignupDraft } from './trade-draft';
import { TradeCategoryCount, TradesService } from './trades.service';

/**
 * Joining as a tradesperson, in two steps.
 *
 * Its own page rather than the members' signup wizard, which is built around a
 * question a tradesperson has no answer to - private seller, or founding an
 * estate agency. Asking a plumber to pick between those is asking them to
 * guess at somebody else's taxonomy.
 *
 *   Step 1  the account: who they are and how they sign in.
 *   Step 2  the work: trades, date of birth, telephone, what they do now.
 *
 * Why the split falls there and not somewhere tidier: uploading a certificate
 * needs an authenticated request, so documents cannot be collected before the
 * account exists. Everything that can be asked before registration is asked
 * here, and the uploads wait for the profile page - which this flow goes
 * straight to, framed as the last step.
 *
 * Step two's answers are kept in sessionStorage across registration and email
 * verification so nothing is typed twice. Best effort only: if the stash is
 * lost - verifying on a phone, closing the tab - the profile page opens blank
 * and they fill it in. Nothing downstream trusts it, and the server validates
 * the same fields whatever arrives.
 */
@Component({
  selector: 'app-trade-signup',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink, NavbarFullComponent, FooterComponent],
  templateUrl: './trade-signup.component.html',
  styleUrl: './trade-auth.component.scss'
})
export class TradeSignupComponent implements OnInit {
  private readonly trades = inject(TradesService);
  private readonly auth = inject(AuthLoginService);
  private readonly fb = inject(FormBuilder);
  private readonly router = inject(Router);
  private readonly seo = inject(SeoService);
  private readonly toastr = inject(ToastrService);

  account!: FormGroup;
  work!: FormGroup;

  isChecking = true;
  isSubmitting = false;
  showPassword = false;
  error = '';

  /** 1 or 2. The form is short enough that a number beats a progress bar. */
  step = 1;

  categories: TradeCategoryCount[] = [];
  selectedTrades: number[] = [];

  /** Where verifying the address leads, once it is proven. */
  private readonly returnUrl = '/trades/me';

  readonly steps = [
    { icon: 'mdi-account-plus-outline', text: 'Your account' },
    { icon: 'mdi-hammer-screwdriver', text: 'Your work' },
    { icon: 'mdi-certificate-outline', text: 'Proof of skills' }
  ];

  /** The latest date of birth that could belong to a working adult. */
  readonly latestBirthDate = isoDate(-16);

  /** And the earliest, so the picker does not offer 1890. */
  readonly earliestBirthDate = isoDate(-100);

  ngOnInit(): void {
    this.seo.apply({
      title: 'Join Sewili Trades',
      description:
        'List yourself as a mason, electrician, plumber, tiler or painter on Sewili. '
        + 'Be found by homeowners and letting managers in your area.',
      canonicalPath: '/trades/signup'
    });

    this.account = this.fb.group(
      {
        firstName: ['', [Validators.required, Validators.maxLength(60)]],
        lastName: ['', [Validators.required, Validators.maxLength(60)]],
        username: ['', [Validators.required, Validators.minLength(3), Validators.maxLength(40)]],
        email: ['', [Validators.required, Validators.email]],
        password: ['', [Validators.required, Validators.minLength(8)]],
        confirmPassword: ['', Validators.required],
        acceptTerms: [false, Validators.requiredTrue]
      },
      { validators: [passwordsMatch] }
    );

    this.work = this.fb.group({
      dateOfBirth: ['', Validators.required],
      phone: ['', [Validators.required, Validators.minLength(7)]],
      currentOccupation: ['', [Validators.required, Validators.maxLength(200)]],
      baseCity: ['', [Validators.required, Validators.maxLength(120)]],
      yearsExperience: [null as number | null],
      headline: ['', Validators.maxLength(160)]
    });

    this.trades.categories().subscribe((categories) => (this.categories = categories));

    // A bookmark reaches this address directly, so somebody already signed in
    // is sent where they belong rather than shown a join form.
    this.trades.landing().subscribe((landing) => {
      if (landing.isSignedIn) {
        this.router.navigate(['/trades', 'me'], { replaceUrl: true });
        return;
      }

      this.isChecking = false;
    });
  }

  // ---------- moving between the steps ----------

  next(): void {
    this.account.markAllAsTouched();
    this.error = '';

    if (this.account.invalid) {
      return;
    }

    this.step = 2;
    this.scrollUp();
  }

  back(): void {
    this.step = 1;
    this.error = '';
    this.scrollUp();
  }

  private scrollUp(): void {
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  // ---------- trades ----------

  toggleTrade(trade: number): void {
    const at = this.selectedTrades.indexOf(trade);

    if (at >= 0) {
      this.selectedTrades.splice(at, 1);
      return;
    }

    // A cap, because a profile claiming eight trades reads as somebody who
    // does none of them well - and a card only has room to lead with one.
    if (this.selectedTrades.length >= 5) {
      this.toastr.info('Five trades is the most a profile can list.');
      return;
    }

    this.selectedTrades.push(trade);
  }

  isTradeOn(trade: number): boolean {
    return this.selectedTrades.includes(trade);
  }

  /** The one a card will lead with: whichever they picked first. */
  get primaryTradeName(): string {
    return this.categories.find((row) => row.trade === this.selectedTrades[0])?.name ?? '';
  }

  // ---------- submitting ----------

  submit(event: Event): void {
    event.preventDefault();

    this.work.markAllAsTouched();
    this.error = '';

    if (!this.selectedTrades.length) {
      this.error = 'Choose at least one trade.';
      return;
    }

    if (this.work.invalid) {
      return;
    }

    const account = this.account.value;

    this.isSubmitting = true;

    this.auth
      .register({
        username: String(account.username || '').trim(),
        firstName: String(account.firstName || '').trim(),
        lastName: String(account.lastName || '').trim(),
        email: String(account.email || '').trim(),
        password: account.password,

        // The one-person Agent row registration gives everybody. Joining a
        // trades firm happens afterwards, from the profile, by its code.
        isStandalone: true,
        agent: null,
        tenantId: null,
        invitationToken: null,

        // Grants WORKER on registration, in both stores. Without it the
        // account could not use the trades sign-in it was just created on,
        // which admits tradespeople only - so it could never get back in to
        // finish the profile.
        joinAsWorker: true
      })
      .subscribe({
        next: () => {
          this.stashWork();
          this.toastr.success('Check your email for a confirmation code.');

          // The code comes first: the account exists but has proven nothing.
          // Where they were headed rides in navigation state rather than the
          // query string - it ends up in history, in referrers and in any log
          // that records addresses, and it is only a convenience.
          this.router.navigate(['/auth/verify-email'], {
            state: {
              email: String(account.email || '').trim(),
              returnUrl: this.returnUrl
            }
          });
        },
        error: (err: any) => {
          this.isSubmitting = false;

          // Back to step one: everything the server refuses here - the address
          // is taken, the username is taken - is a field on that step, and
          // leaving them on step two would hide the thing they have to change.
          this.step = 1;
          this.error = this.messageFor(err);
          this.scrollUp();
        }
      });
  }

  /**
   * Keeps step two for the profile form to pick up.
   *
   * Wrapped, and never fatal: sessionStorage throws in a private window and can
   * be blocked outright, and losing this costs somebody retyping four fields
   * rather than losing their account.
   */
  private stashWork(): void {
    if (typeof sessionStorage === 'undefined') {
      return;
    }

    const draft: TradeSignupDraft = {
      trades: [...this.selectedTrades],
      dateOfBirth: String(this.work.value.dateOfBirth || ''),
      phone: String(this.work.value.phone || ''),
      currentOccupation: String(this.work.value.currentOccupation || ''),
      baseCity: String(this.work.value.baseCity || ''),
      yearsExperience: this.work.value.yearsExperience ?? null,
      headline: String(this.work.value.headline || '')
    };

    try {
      sessionStorage.setItem(TRADE_DRAFT_KEY, JSON.stringify(draft));
    } catch {
      // Blocked or full. The profile form simply opens blank.
    }
  }

  /**
   * The server's own words where it gave any.
   *
   * It says useful things here - "an account already exists for that address",
   * "that username is taken" - and replacing them with a generic failure turns
   * a fixable typo into a dead end.
   */
  private messageFor(error: any): string {
    const body = error?.error || {};

    const said = String(
      body?.Message ||
      body?.message ||
      body?.ResponseBody?.Description ||
      body?.responseBody?.description ||
      ''
    ).trim();

    return said || 'Your account could not be created. Please try again.';
  }

  // ---------- template helpers ----------

  control(name: string): AbstractControl | null {
    return this.account.get(name) ?? this.work.get(name);
  }

  invalid(name: string): boolean {
    const control = this.control(name);

    return !!control && control.touched && control.invalid;
  }

  get passwordsDiffer(): boolean {
    return (
      !!this.account.errors?.['passwordsDiffer'] &&
      !!this.account.get('confirmPassword')?.touched
    );
  }

  togglePassword(): void {
    this.showPassword = !this.showPassword;
  }

  icon(trade: number): string {
    return TRADE_ICONS[trade] ?? 'mdi-tools';
  }
}

/** A date this many years from today, as yyyy-MM-dd for a date input. */
function isoDate(yearsFromNow: number): string {
  const date = new Date();
  date.setFullYear(date.getFullYear() + yearsFromNow);

  return date.toISOString().slice(0, 10);
}

/**
 * The two passwords have to agree.
 *
 * On the group rather than the field, because it is a fact about the pair - a
 * validator on the confirmation alone does not re-run when the first one is
 * edited, so correcting the original leaves the error showing.
 */
function passwordsMatch(group: AbstractControl): ValidationErrors | null {
  const password = group.get('password')?.value;
  const confirm = group.get('confirmPassword')?.value;

  if (!password || !confirm) {
    return null;
  }

  return password === confirm ? null : { passwordsDiffer: true };
}

const TRADE_ICONS: Record<number, string> = {
  1: 'mdi-wall',
  2: 'mdi-flash',
  3: 'mdi-pipe-wrench',
  4: 'mdi-grid',
  5: 'mdi-format-paint',
  6: 'mdi-window-closed-variant',
  7: 'mdi-saw-blade',
  8: 'mdi-home-roof',
  9: 'mdi-fire',
  10: 'mdi-air-conditioner',
  11: 'mdi-flower',
  12: 'mdi-spray-bottle',
  13: 'mdi-bug',
  14: 'mdi-truck',
  99: 'mdi-tools'
};
