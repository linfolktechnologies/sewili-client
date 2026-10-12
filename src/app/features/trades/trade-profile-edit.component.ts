import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { NavbarFullComponent } from '../../components/navbar-full/navbar-full.component';
import { FooterComponent } from '../../shared/widgets/footer/footer.component';
import { SeoService } from '../../shared/services/seo.service';
import { takeTradeSignupDraft } from './trade-draft';
import { TranslatePipe } from '../../shared/i18n/translate.pipe';
import {
  SaveTradeDocument,
  TradeCategoryCount,
  TradeProfileDetail,
  TradeVerification,
  TradeVerificationDocument,
  TradesService
} from './trades.service';

/**
 * A tradesperson's own profile: the form that creates it and the form that
 * edits it, which are the same form.
 *
 * One page rather than a wizard. Everything here is one screen's worth, and a
 * tradesperson filling this in is likely to be doing it on a phone between
 * jobs - four steps with a Next button is four chances to lose them.
 *
 * The telephone number is the one field that does not round-trip. It is
 * encrypted in the database, so the form cannot show what is stored; an empty
 * box means "leave the number alone" rather than "clear it", and the page says
 * so where the field is. Their own number is shown when the server hands it
 * back - it will, for them - so an edit is not blind.
 */
@Component({
  selector: 'app-trade-profile-edit',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, NavbarFullComponent, FooterComponent, TranslatePipe],
  templateUrl: './trade-profile-edit.component.html',
  styleUrl: './trade-profile-edit.component.scss'
})
export class TradeProfileEditComponent implements OnInit {
  private readonly trades = inject(TradesService);
  private readonly router = inject(Router);
  private readonly seo = inject(SeoService);
  private readonly toastr = inject(ToastrService);

  isLoading = true;
  isSaving = false;

  /** Null until they have one. Its absence is what makes this a join form. */
  existing: TradeProfileDetail | null = null;

  categories: TradeCategoryCount[] = [];
  areaSuggestions: string[] = [];

  // ---------- the form ----------

  headline = '';
  about = '';
  selectedTrades: number[] = [];
  areas: string[] = [];
  areaDraft = '';
  baseCity = '';
  baseDistrict = '';
  travelRadiusKm: number | null = null;
  yearsExperience: number | null = null;
  hourlyRate: number | null = null;
  isAvailable = true;
  phone = '';
  alternatePhone = '';
  companyAgentCode = '';

  dateOfBirth = '';
  currentOccupation = '';

  /** What is stored now, so the form can say "leave blank to keep this". */
  storedPhone = '';

  errors: string[] = [];

  // ---------- proof of skills ----------

  /**
   * The verification state as the server last reported it, or null for
   * somebody who has never offered anything.
   */
  verification: TradeVerification | null = null;

  /** Documents already stored, minus any they have removed on this screen. */
  keptDocuments: TradeVerificationDocument[] = [];

  /** Uploaded on this screen and not yet saved with the profile. */
  newDocuments: SaveTradeDocument[] = [];

  isUploading = false;
  uploadError = '';

  /** True once they touch the document list, so a plain edit leaves it alone. */
  private documentsTouched = false;

  /** The latest and earliest dates a working adult could have been born. */
  readonly latestBirthDate = isoDate(-16);
  readonly earliestBirthDate = isoDate(-100);

  ngOnInit(): void {
    this.seo.apply({
      title: 'My trades profile',
      description: 'Create or edit your Sewili trades profile.',
      canonicalPath: '/trades/me'
    });

    this.trades.categories().subscribe((categories) => (this.categories = categories));
    this.trades.areas().subscribe((areas) => (this.areaSuggestions = areas));

    this.trades.landing().subscribe((landing) => (this.isListed = landing.isActive));

    this.trades.mine().subscribe(({ profile, contact }) => {
      this.existing = profile;

      if (profile) {
        const w = profile.worker;

        this.headline = w.headline ?? '';
        this.about = w.about ?? '';
        this.selectedTrades = [...(w.trades ?? [])]
          .sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary))
          .map((skill) => skill.trade);
        this.areas = [...(w.areas ?? [])];
        this.baseCity = w.baseCity ?? '';
        this.baseDistrict = w.baseDistrict ?? '';
        this.travelRadiusKm = w.travelRadiusKm ?? null;
        this.yearsExperience = w.yearsExperience ?? null;
        this.hourlyRate = w.hourlyRate ?? null;
        this.isAvailable = w.isAvailable;
        this.companyAgentCode = w.company?.agentCode ?? '';
        this.currentOccupation = w.currentOccupation ?? '';
        this.storedPhone = contact?.phone ?? '';

        this.verification = profile.verification ?? null;
        this.keptDocuments = [...(profile.verification?.documents ?? [])];
      }

      // What they typed on the signup page, carried over so nothing is asked
      // twice. Only ever applied to a profile that does not exist yet: a
      // stale draft must not overwrite what somebody has since edited.
      if (!profile) {
        this.applySignupDraft();
      }

      this.isLoading = false;
    });
  }

  /**
   * Fills the form from the signup page, if that is where they came from.
   *
   * Best effort by design: the stash lives in sessionStorage and is simply
   * absent when somebody confirmed their email on another device. A miss
   * means a blank form, never an error.
   */
  private applySignupDraft(): void {
    const draft = takeTradeSignupDraft();

    if (!draft) {
      return;
    }

    this.selectedTrades = [...draft.trades];
    this.dateOfBirth = draft.dateOfBirth || '';
    this.phone = draft.phone || '';
    this.currentOccupation = draft.currentOccupation || '';
    this.baseCity = draft.baseCity || '';
    this.yearsExperience = draft.yearsExperience ?? null;
    this.headline = draft.headline || '';
  }

  // ---------- proof of skills ----------

  /**
   * Uploads a chosen file and remembers where it went.
   *
   * Through media-api's document route, which encrypts what it stores - never
   * the image route, which runs ImageMagick over everything it is handed and
   * fails outright on a PDF.
   *
   * The file goes up now rather than with the form so that a slow scan does
   * not hold the whole profile hostage, and so the form only ever carries a
   * storage key.
   */
  chooseDocument(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input?.files?.[0];

    if (!file) {
      return;
    }

    this.uploadError = '';

    // Checked here as well as on the server, so somebody does not wait for a
    // 15 MB upload to be told it was too big.
    if (file.size > 15_000_000) {
      this.uploadError = 'Documents can be up to 15 MB.';
      input.value = '';
      return;
    }

    this.isUploading = true;

    const reader = new FileReader();

    reader.onerror = () => {
      this.isUploading = false;
      this.uploadError = 'That file could not be read. Please choose it again.';
      input.value = '';
    };

    reader.onload = () => {
      const base64 = String(reader.result || '');

      this.trades.uploadDocument({ base64, fileName: file.name, title: file.name }).subscribe({
        next: (saved) => {
          this.isUploading = false;
          this.documentsTouched = true;

          this.newDocuments.push({
            trade: this.selectedTrades[0] ?? null,
            title: file.name,

            // The relative key, not the absolute URL: the media address is
            // per-environment configuration and must not be stored.
            fileLocation: saved.relativeUrl || saved.url,
            fileName: saved.fileName || file.name
          });

          input.value = '';
        },
        error: (err) => {
          this.isUploading = false;
          this.uploadError =
            err?.error?.responseBody?.description || err?.message || 'That file could not be uploaded.';
          input.value = '';
        }
      });
    };

    reader.readAsDataURL(file);
  }

  removeNewDocument(index: number): void {
    this.newDocuments.splice(index, 1);
    this.documentsTouched = true;
  }

  removeStoredDocument(id: number): void {
    this.keptDocuments = this.keptDocuments.filter((document) => document.id !== id);
    this.documentsTouched = true;
  }

  setDocumentTrade(document: SaveTradeDocument, value: string): void {
    const trade = Number(value);
    document.trade = Number.isFinite(trade) && trade > 0 ? trade : null;
  }

  get documentCount(): number {
    return this.keptDocuments.length + this.newDocuments.length;
  }

  /** 0 NotSubmitted, 1 Pending, 2 Verified, 3 Rejected. */
  get verificationStatus(): number {
    return this.verification?.status ?? 0;
  }

  // ---------- trades ----------

  toggleTrade(trade: number): void {
    const at = this.selectedTrades.indexOf(trade);

    if (at >= 0) {
      this.selectedTrades.splice(at, 1);
      return;
    }

    // A cap, because a profile claiming eight trades reads as somebody who
    // does none of them well - and the card only has room to lead with one.
    if (this.selectedTrades.length >= 5) {
      this.toastr.info('Five trades is the most a profile can list.');
      return;
    }

    this.selectedTrades.push(trade);
  }

  isTradeOn(trade: number): boolean {
    return this.selectedTrades.includes(trade);
  }

  /** The one a card leads with: whichever they picked first. */
  get primaryTradeName(): string {
    const first = this.selectedTrades[0];

    return this.categories.find((row) => row.trade === first)?.name ?? '';
  }

  // ---------- areas ----------

  addArea(value?: string): void {
    const name = String(value ?? this.areaDraft ?? '').trim();

    if (!name) {
      return;
    }

    if (!this.areas.some((area) => area.toLowerCase() === name.toLowerCase())) {
      this.areas.push(name);
    }

    this.areaDraft = '';
  }

  removeArea(value: string): void {
    this.areas = this.areas.filter((area) => area !== value);
  }

  get areaOptions(): string[] {
    return this.areaSuggestions
      .filter((area) => !this.areas.some((chosen) => chosen.toLowerCase() === area.toLowerCase()))
      .slice(0, 12);
  }

  // ---------- saving ----------

  save(): void {
    this.errors = this.validate();

    if (this.errors.length) {
      return;
    }

    this.isSaving = true;

    this.trades
      .save({
        headline: this.headline.trim() || null,
        about: this.about.trim() || null,
        trades: this.selectedTrades,
        areas: this.areas,
        baseCity: this.baseCity.trim() || null,
        baseDistrict: this.baseDistrict.trim() || null,
        travelRadiusKm: this.travelRadiusKm,
        yearsExperience: this.yearsExperience,
        hourlyRate: this.hourlyRate,
        isAvailable: this.isAvailable,
        dateOfBirth: this.dateOfBirth || null,
        currentOccupation: this.currentOccupation.trim() || null,

        // Blank means "leave the stored number alone", which is why this is
        // not sent as an empty string.
        phone: this.phone.trim() || null,
        alternatePhone: this.alternatePhone.trim() || null,
        companyAgentCode: this.companyAgentCode.trim() || null,

        // Left out entirely unless they touched the list. Sending it on every
        // save would mean editing a headline re-submits the certificates for
        // review, which takes an existing badge away.
        documents: this.documentsTouched
          ? [
              ...this.keptDocuments.map((d) => ({ id: d.id, trade: d.trade, title: d.title })),
              ...this.newDocuments
            ]
          : null
      })
      .subscribe({
        next: (result) => {
          this.isSaving = false;
          this.isListed = true;
          this.documentsTouched = false;
          this.toastr.success(
            this.existing ? 'Your profile was updated.' : 'Your trades profile is live.'
          );

          if (result?.tradeCode) {
            this.router.navigate(['/trades', result.tradeCode]);
          }
        },
        error: (error) => {
          this.isSaving = false;
          this.errors = [
            error?.error?.responseBody?.description || 'Your profile could not be saved.'
          ];
        }
      });
  }

  /**
   * What has to be there before this is worth publishing.
   *
   * Checked here so somebody is not sent a round trip to be told they forgot a
   * trade - the server checks the same things, because a form is a convenience
   * and an endpoint is the rule.
   */
  private validate(): string[] {
    const problems: string[] = [];

    if (!this.selectedTrades.length) {
      problems.push('Choose at least one trade.');
    }

    if (!this.existing && !this.phone.trim()) {
      problems.push('A telephone number is needed so people can reach you.');
    }

    if (!this.existing && !this.dateOfBirth) {
      problems.push('A date of birth is needed before we can check any certificates.');
    }

    if (!this.baseCity.trim() && !this.areas.length) {
      problems.push('Add the town you work from, or the areas you travel to.');
    }

    if (this.hourlyRate !== null && this.hourlyRate < 0) {
      problems.push('An hourly rate cannot be negative.');
    }

    return problems;
  }

  // ---------- listing ----------

  /**
   * Takes the profile out of the directory, or puts it back.
   *
   * Not a delete, and worded as what it is. Their reviews are other people's
   * words and their history belongs to the tenancies they worked on; unlisting
   * loses neither and is reversible from this same button.
   */
  toggleListed(): void {
    if (!this.existing) {
      return;
    }

    const listed = !this.isListed;

    this.trades.setListed(listed).subscribe((ok) => {
      if (!ok) {
        this.toastr.error('That could not be changed just now.');
        return;
      }

      // Re-read rather than assume: the server decides what "listed" means and
      // a flag flipped locally is a screen that disagrees with the directory.
      this.trades.landing().subscribe((landing) => {
        this.isListed = landing.isActive;
        this.toastr.success(listed ? 'Your profile is listed again.' : 'Your profile is hidden.');
      });
    });
  }

  /**
   * Whether the directory is currently showing them.
   *
   * Asked of the server rather than inferred from "they have a profile": the
   * detail endpoint returns a hidden profile to its own owner, which is what
   * makes this page reachable at all, so its presence says nothing about
   * whether anybody else can see it.
   */
  isListed = false;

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
