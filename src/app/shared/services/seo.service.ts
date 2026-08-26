import { DOCUMENT } from '@angular/common';
import { Injectable, inject } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';

/** What a page wants said about itself. Everything is optional but the title. */
export interface PageSeo {
  title: string;
  description?: string;

  /** The path this page should be indexed under, e.g. /advert/details/{code}. */
  canonicalPath?: string;

  /** An absolute image URL for the share card. */
  image?: string;

  /** 'website' for ordinary pages, 'article' or 'product' where it fits. */
  type?: string;

  /**
   * True for a page that works but should not be indexed - a signed-in
   * dashboard, a payment return, a search permutation.
   */
  noIndex?: boolean;
}

/**
 * What a search engine and a link preview are told about the page.
 *
 * One service rather than each component reaching for Title and Meta, because
 * the tags have to be *replaced* on every navigation, not merely added. This is
 * a single-page application: nothing reloads the document, so a description set
 * on the listing page is still sitting there when somebody navigates to the
 * profile page, and whatever the crawler renders last is what it files.
 *
 * A caveat worth stating plainly: this runs in the browser. Google executes
 * JavaScript and will see these, though on a slower schedule than server-
 * rendered markup. Most social scrapers and several other crawlers do not
 * execute anything, so for them only the defaults in index.html exist. Fixing
 * that properly means server-side rendering, which is a much larger change.
 */
@Injectable({ providedIn: 'root' })
export class SeoService {
  private readonly title = inject(Title);
  private readonly meta = inject(Meta);
  private readonly document = inject(DOCUMENT);

  /** Where the canonical URLs point. The site's public address, not the host. */
  private readonly origin = 'https://sewili.com';

  private readonly defaultDescription =
    'Browse houses, apartments and land for sale or rent across Sri Lanka.';

  /** The site's name, appended once and only once. */
  private readonly brand = 'Sewili';

  /**
   * How much of the title a search result actually shows.
   *
   * Google renders roughly 60 characters and cuts the rest mid-word, so a
   * hundred-character title is not extra information - it is an ellipsis where
   * the useful part should have been. The brand is appended after the trim, so
   * it survives.
   */
  private readonly titleLimit = 58;

  /** Everything a page can say, applied in one call. */
  apply(page: PageSeo): void {
    const title = this.composeTitle(page.title);
    const description = this.truncate(
      this.clean(page.description) || this.defaultDescription, 160);

    this.title.setTitle(title);

    this.set('name', 'description', description);
    this.set('property', 'og:title', title);
    this.set('property', 'og:description', description);
    this.set('property', 'og:type', page.type || 'website');
    this.set('name', 'twitter:title', title);
    this.set('name', 'twitter:description', description);

    const url = this.absolute(page.canonicalPath);
    this.set('property', 'og:url', url);
    this.setCanonical(url);

    if (page.image) {
      this.set('property', 'og:image', page.image);
      this.set('name', 'twitter:image', page.image);
    } else {
      this.meta.removeTag("property='og:image'");
      this.meta.removeTag("name='twitter:image'");
    }

    // Pages that work but should not be indexed say so rather than being left
    // out of the sitemap and hoped about.
    if (page.noIndex) {
      this.set('name', 'robots', 'noindex, follow');
    } else {
      this.meta.removeTag("name='robots'");
    }
  }

  /**
   * For a page that is fine to visit and pointless to index - a dashboard, a
   * payment return, an inbox.
   */
  noIndex(title: string): void {
    this.apply({ title, noIndex: true });
  }

  /**
   * The page's own words, trimmed, with the site name on the end.
   *
   * Composed here rather than by each page for two reasons that both showed up
   * the moment this was used: a listing whose title and address are both long
   * produced something no search result would ever display in full, and an
   * agency that happens to be called Sewili produced "Sewili | Sewili".
   */
  private composeTitle(raw: string): string {
    let title = this.clean(raw);

    // A page may already have appended the brand; take it off and let the one
    // rule below put it back.
    const suffix = ` | ${this.brand}`;

    while (title.toLowerCase().endsWith(suffix.toLowerCase())) {
      title = title.slice(0, -suffix.length).trim();
    }

    if (!title) {
      return this.brand;
    }

    if (title.length > this.titleLimit) {
      const cut = title.lastIndexOf(' ', this.titleLimit - 1);
      title = (cut > 20 ? title.slice(0, cut) : title.slice(0, this.titleLimit)).trimEnd();
    }

    // Only if the words do not already carry it - an agency named after the
    // site would otherwise say it twice.
    return title.toLowerCase().includes(this.brand.toLowerCase())
      ? title
      : title + suffix;
  }

  private set(attribute: 'name' | 'property', key: string, content: string): void {
    if (!content) {
      return;
    }

    // updateTag rather than addTag: on a route change the tag already exists,
    // and adding a second one leaves the crawler to choose between them.
    this.meta.updateTag({ [attribute]: key, content } as any, `${attribute}='${key}'`);
  }

  /**
   * One canonical link, rewritten in place.
   *
   * Without this every route shares the home page's canonical, which tells a
   * crawler that the whole site is one page and that nothing else deserves to
   * be indexed.
   */
  private setCanonical(url: string): void {
    let link = this.document.querySelector<HTMLLinkElement>("link[rel='canonical']");

    if (!link) {
      link = this.document.createElement('link');
      link.setAttribute('rel', 'canonical');
      this.document.head.appendChild(link);
    }

    link.setAttribute('href', url);
  }

  private absolute(path?: string): string {
    const value = this.clean(path);

    if (!value) {
      return this.origin + (this.document.location?.pathname || '/');
    }

    return value.startsWith('http') ? value : this.origin + (value.startsWith('/') ? value : '/' + value);
  }

  private clean(value?: string | null): string {
    return String(value ?? '').replace(/\s+/g, ' ').trim();
  }

  /** Search results truncate around 160 characters; better to cut on a word. */
  private truncate(value: string, limit: number): string {
    if (value.length <= limit) {
      return value;
    }

    const cut = value.lastIndexOf(' ', limit - 1);

    return (cut > 40 ? value.slice(0, cut) : value.slice(0, limit - 1)).trimEnd() + '…';
  }

  // ---------- structured data ----------

  /**
   * A JSON-LD block describing the page's subject.
   *
   * This is what produces a rich result rather than a plain blue link - a
   * listing with its price, address and photograph shown in the search page.
   * Replaced rather than appended, for the same reason the meta tags are:
   * nothing reloads the document between routes.
   */
  setStructuredData(data: unknown | null): void {
    const id = 'seo-structured-data';
    const existing = this.document.getElementById(id);

    if (existing) {
      existing.remove();
    }

    if (!data) {
      return;
    }

    const script = this.document.createElement('script');
    script.id = id;
    script.type = 'application/ld+json';
    script.text = JSON.stringify(data);
    this.document.head.appendChild(script);
  }
}
