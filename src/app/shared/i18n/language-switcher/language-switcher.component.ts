import { CommonModule } from '@angular/common';
import { Component, HostListener, ElementRef, inject } from '@angular/core';
import { I18nService, SiteLanguage } from '../i18n.service';
import { UserPreferenceService } from '../user-preference.service';

/**
 * The language picker in the navbar.
 *
 * Each language is written in its own script, never translated into whichever
 * language is currently on. Someone who lands on a Sinhala page and reads only
 * Tamil has to be able to find "தமிழ்" - a list saying "Tamil" in Sinhala
 * letters is no use to them.
 */
@Component({
  selector: 'app-language-switcher',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './language-switcher.component.html',
  styleUrl: './language-switcher.component.scss'
})
export class LanguageSwitcherComponent {
  private readonly i18n = inject(I18nService);
  private readonly preferences = inject(UserPreferenceService);
  private readonly host = inject(ElementRef<HTMLElement>);

  isOpen = false;

  get languages(): SiteLanguage[] {
    return this.i18n.languages();
  }

  get active(): SiteLanguage {
    return this.i18n.currentLanguage();
  }

  /** Two letters is enough to identify the language on a narrow navbar. */
  get activeShortCode(): string {
    return this.active.code.toUpperCase();
  }

  toggle(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    this.isOpen = !this.isOpen;
  }

  select(language: SiteLanguage, event: Event): void {
    event.preventDefault();
    this.isOpen = false;

    if (language.code === this.active.code) {
      return;
    }

    this.i18n.use(language.code).subscribe();

    // Saved to the account as well, so the choice follows the person to their
    // next device. Fire and forget: a signed-out visitor has nowhere to save
    // it, and the switch itself has already happened either way.
    this.preferences.saveLanguage(language.code);
  }

  isActive(language: SiteLanguage): boolean {
    return language.code === this.active.code;
  }

  /** A dropdown left open over the page after a click elsewhere is a nuisance. */
  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (this.isOpen && !this.host.nativeElement.contains(event.target as Node)) {
      this.isOpen = false;
    }
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.isOpen = false;
  }
}
