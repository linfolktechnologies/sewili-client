import { Pipe, PipeTransform } from '@angular/core';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { I18nService } from './i18n.service';

/**
 * Translates a key in a template: {{ 'nav.home' | t }}.
 *
 * Deliberately **impure**. A pure pipe caches on its argument, and the argument
 * here - the key - never changes when the language does, so the old wording
 * would stay on screen after a switch. Impure means it re-evaluates each change
 * detection pass; the work is one dictionary lookup, which is cheaper than the
 * subscription plumbing the alternative needs.
 */
@Pipe({
  name: 't',
  standalone: true,
  pure: false
})
export class TranslatePipe implements PipeTransform {
  constructor(private i18n: I18nService) {}

  transform(key: string, params?: Record<string, string | number>): string {
    return this.i18n.t(key, params);
  }
}

/**
 * Translates an enum value through the reference data:
 * {{ advert.propertyType | refLabel: 'PropertyType' }}.
 *
 * Impure for the same reason as above.
 */
@Pipe({
  name: 'refLabel',
  standalone: true,
  pure: false
})
export class ReferenceLabelPipe implements PipeTransform {
  constructor(private i18n: I18nService) {}

  transform(value: number | string | null | undefined, group: string): string {
    return this.i18n.label(group, value);
  }
}

/**
 * Translates a stored place name for display:
 * {{ advert.cityName | placeName }}.
 *
 * For a whole address line, use `placeLine`, which translates each
 * comma-separated part.
 */
@Pipe({
  name: 'placeName',
  standalone: true,
  pure: false
})
export class PlaceNamePipe implements PipeTransform {
  constructor(private i18n: I18nService) {}

  transform(value: string | null | undefined): string {
    return this.i18n.place(value);
  }
}

/**
 * Translates every part of a pre-joined address line:
 * {{ advert.address | placeLine }}.
 */
@Pipe({
  name: 'placeLine',
  standalone: true,
  pure: false
})
export class PlaceLinePipe implements PipeTransform {
  constructor(private i18n: I18nService) {}

  transform(value: string | null | undefined): string {
    return this.i18n.placeLine(value);
  }
}

/**
 * Renders a content key that holds markup:
 * <div [innerHTML]="'html.footerAbout' | tHtml"></div>.
 *
 * Passed through Angular's sanitiser rather than bypassed with
 * bypassSecurityTrustHtml. The text is typed by an admin, which makes it
 * semi-trusted at best - an account takeover should not become script
 * execution on every page. Sanitising keeps the paragraphs, links and emphasis
 * this is for, and drops anything that could run.
 */
@Pipe({
  name: 'tHtml',
  standalone: true,
  pure: false
})
export class TranslateHtmlPipe implements PipeTransform {
  constructor(private i18n: I18nService, private sanitizer: DomSanitizer) {}

  transform(key: string, params?: Record<string, string | number>): SafeHtml {
    return this.sanitizer.sanitize(1 /* SecurityContext.HTML */, this.i18n.t(key, params)) ?? '';
  }
}
