import { CommonModule } from '@angular/common';
import { Component, computed, inject } from '@angular/core';
import { NavbarFullComponent } from '../../../components/navbar-full/navbar-full.component';
import { FooterComponent } from '../../../components/footer/footer.component';
import { TranslateHtmlPipe, TranslatePipe } from '../../../shared/i18n/translate.pipe';
import { I18nService } from '../../../shared/i18n/i18n.service';

/**
 * The privacy policy, written in reference data rather than in this file.
 *
 * Every word comes from the UI.privacy groups - the same table the rest of the
 * site's wording lives in - so it is edited from the admin console, in every
 * language, without a release, and drawn in whichever language the reader
 * chose. The shipped wording seeds those rows (UiContentSeeder) and stands in
 * until they load.
 *
 * The sections are whatever keys exist under privacy.section, in order: a
 * section added in the console (group "UI.privacy.section", name "s13")
 * appears here by itself, and one left blank is skipped rather than drawn as
 * an empty heading. Each is HTML and goes through tHtml, which sanitises it -
 * the text is an admin's, which is not the same as trusted.
 */
@Component({
  selector: 'app-privacy',
  standalone: true,
  imports: [CommonModule, NavbarFullComponent, FooterComponent, TranslatePipe, TranslateHtmlPipe],
  templateUrl: './privacy.component.html',
  styleUrl: './privacy.component.scss'
})
export class PrivacyComponent {
  private readonly i18n = inject(I18nService);

  /** Recomputed when the language changes, which is what re-reads the keys. */
  readonly sections = computed(() => {
    this.i18n.current();
    return this.i18n
      .keysUnder('privacy.section')
      .filter((key) => this.i18n.t(key).trim().length > 0 && this.i18n.t(key) !== key);
  });

  print(): void {
    if (typeof window !== 'undefined') {
      window.print();
    }
  }
}
