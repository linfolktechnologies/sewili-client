import { CommonModule } from '@angular/common';
import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { I18nService, SiteLanguage } from '../../../shared/i18n/i18n.service';
import { TranslatePipe } from '../../../shared/i18n/translate.pipe';
import { UserPreferenceService } from '../../../shared/i18n/user-preference.service';
import {
  AreaUnit,
  AreaUnitsService,
  BUILDING_UNITS,
  DEFAULT_BUILDING_UNIT,
  DEFAULT_LAND_UNIT,
  LAND_UNITS
} from '../../../shared/services/area-units.service';

@Component({
  selector: 'app-user-settings',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslatePipe],
  templateUrl: './user-settings.component.html',
  styleUrl: './user-settings.component.scss'
})
export class UserSettingsComponent {
  private readonly i18n = inject(I18nService);
  private readonly preferences = inject(UserPreferenceService);

  /** Public: the template names each unit through it, so the words match the form. */
  readonly units = inject(AreaUnitsService);

  isSaving = false;
  saveNotice = '';
  saveError = '';

  settings = {
    language: 'en',
    areaUnit: DEFAULT_BUILDING_UNIT as AreaUnit,
    landUnit: DEFAULT_LAND_UNIT as AreaUnit,
    theme: 'light',
    contactVisibility: 'show',
  };

  readonly buildingUnitOptions = BUILDING_UNITS;
  readonly landUnitOptions = LAND_UNITS;

  themeOptions = [
    { value: 'light', label: 'Light' },
    { value: 'dark', label: 'Dark' },
  ];

  contactVisibilityOptions = [
    { value: 'show', label: 'Contact number shown initially' },
    { value: 'hide', label: 'Contact number hidden initially' },
  ];

  /**
   * From the service rather than a list here, so a language added on the server
   * appears in this dropdown without a front-end change - and so it can never
   * disagree with the navbar picker.
   */
  get languageOptions(): SiteLanguage[] {
    return this.i18n.languages();
  }

  ngOnInit(): void {
    // The live language, not whatever was last written to this blob: the navbar
    // picker can have changed it since, and showing the stale one would make
    // the next save quietly revert the user's choice.
    this.settings.language = this.i18n.current();

    // From the account, not the stored blob: units are a server-side
    // preference now, and the same account on another machine should measure
    // things the same way.
    this.units.load().subscribe(() => {
      this.settings.areaUnit = this.units.buildingUnit();
      this.settings.landUnit = this.units.landUnit();
    });

    const raw = localStorage.getItem('userProfileSettings');
    if (!raw) {
      this.applyTheme(this.settings.theme);
      return;
    }

    try {
      const parsed = JSON.parse(raw);
      this.settings = {
        ...this.settings,
        ...parsed,
        // Language is owned by the i18n service, and the units by the account,
        // so the stored blob does not get to override either.
        language: this.i18n.current(),
        areaUnit: this.settings.areaUnit,
        landUnit: this.settings.landUnit,
      };
    } catch {
      // Keep defaults when storage data is invalid.
    }

    this.applyTheme(this.settings.theme);
  }

  saveSettings(): void {
    this.isSaving = true;
    this.saveNotice = '';
    this.saveError = '';

    localStorage.setItem('userProfileSettings', JSON.stringify(this.settings));
    this.applyTheme(this.settings.theme);

    // Switch the site first: it is instant and local, so the page is already in
    // the new language while the save is still in flight.
    this.i18n.use(this.settings.language).subscribe();

    // Units go to the account too. Applied locally by the service as it saves,
    // so a form opened straight afterwards is already in the chosen unit.
    this.units.save(this.settings.areaUnit, this.settings.landUnit).subscribe();

    this.preferences.saveLanguageAndReport(this.settings.language).subscribe({
      next: () => {
        this.isSaving = false;
        this.saveNotice = this.i18n.t('settings.saved');
      },
      error: () => {
        this.isSaving = false;
        // The language did change and is remembered in this browser; only the
        // account copy failed. Saying so is more useful than a bare error.
        this.saveError = this.i18n.t('settings.saveFailed');
      }
    });
  }

  previewTheme(theme: string): void {
    this.settings.theme = theme;
    this.applyTheme(theme);
  }

  private applyTheme(theme: string): void {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
      return;
    }
    root.classList.remove('dark');
  }

}
