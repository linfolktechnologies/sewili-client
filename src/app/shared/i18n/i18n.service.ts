import { HttpClient } from '@angular/common/http';
import { Injectable, computed, signal } from '@angular/core';
import { Observable, of } from 'rxjs';
import { catchError, finalize, map, shareReplay, tap } from 'rxjs/operators';
import { environment } from '../../../environments/environment';

/** Mirrors sewili.shared.contracts.Localization.SupportedLanguages. */
export interface SiteLanguage {
  code: string;
  culture: string;
  englishName: string;
  nativeName: string;
  isDefault: boolean;
}

/** One option in a lookup list, already translated by the API. */
export interface ReferenceItem {
  name: string;
  value: number | null;
  label: string;
  sortOrder: number;
}

/** Everything for one language, in one response. */
interface Bootstrap {
  language: string;
  version: string;
  languages: SiteLanguage[];
  content: Record<string, string>;
  htmlKeys: string[];
  groups: Record<string, ReferenceItem[]>;
  placeNames: Record<string, string>;
}

/** Where the chosen language lives between visits. */
const STORAGE_KEY = 'preferredLanguage';

/** Where the last server response lives, so a return visit paints instantly. */
const CACHE_PREFIX = 'sewili.i18n.';

/**
 * The languages the picker offers before the API has answered. Hard-coded on
 * purpose: the navbar renders on the first paint, and a picker that appears a
 * beat later moves the page under the reader's cursor. The API list replaces
 * this as soon as it arrives.
 */
const FALLBACK_LANGUAGES: SiteLanguage[] = [
  { code: 'en', culture: 'en-US', englishName: 'English', nativeName: 'English', isDefault: true },
  { code: 'si', culture: 'si-LK', englishName: 'Sinhala', nativeName: 'සිංහල', isDefault: false },
  { code: 'ta', culture: 'ta-LK', englishName: 'Tamil', nativeName: 'தமிழ்', isDefault: false },
  { code: 'ru', culture: 'ru-RU', englishName: 'Russian', nativeName: 'Русский', isDefault: false },
  { code: 'zh', culture: 'zh-CN', englishName: 'Chinese', nativeName: '中文', isDefault: false }
];

/**
 * What language the site is in, and every word that depends on it.
 *
 * The wording comes from the database, so it can be reworded or retranslated in
 * the admin console without a release. That leaves one problem: the app cannot
 * paint until it has words, and a network round trip on every cold load is a
 * blank screen. Three layers solve it, tried in order and merged:
 *
 *   1. **The bundled JSON** in assets. Ships with the app, so it is available
 *      on the very first frame and when the network is not. It is the floor:
 *      whatever release you are running, these keys exist.
 *   2. **Local storage**, holding the last server response. A returning visitor
 *      renders the current wording immediately, before any request.
 *   3. **The server**, which is authoritative and refreshes both of the above.
 *
 * A key missing from one layer falls through to the next, then to English, then
 * to the key itself - so a half-finished translation shows readable text rather
 * than blanks.
 *
 * Everything is exposed through signals, so templates re-render on a language
 * switch without anyone subscribing or unsubscribing.
 */
@Injectable({ providedIn: 'root' })
export class I18nService {
  /** The active language code. Everything reactive hangs off this. */
  readonly current = signal<string>('en');

  readonly languages = signal<SiteLanguage[]>(FALLBACK_LANGUAGES);

  /** The merged wording for the active language, as dotted keys. */
  private readonly dictionary = signal<Record<string, string>>({});

  /** English, kept loaded as the fallback for a key a translation lacks. */
  private readonly fallbackDictionary = signal<Record<string, string>>({});

  private readonly referenceGroups = signal<Record<string, ReferenceItem[]>>({});

  /** Keys whose value is markup and must be bound as HTML, not text. */
  private readonly htmlKeys = signal<Set<string>>(new Set());

  /**
   * English place name to its translation. Addresses are stored as free text
   * in English with no link back to the Cities table, so an advert saved last
   * year can only be translated by looking up the words it holds.
   */
  private readonly placeNames = signal<Record<string, string>>({});

  readonly ready = signal(false);

  readonly currentLanguage = computed(
    () => this.languages().find((l) => l.code === this.current()) ?? FALLBACK_LANGUAGES[0]
  );

  /** Bundled dictionaries already read, so switching back costs nothing. */
  private readonly bundled = new Map<string, Record<string, string>>();

  /**
   * Requests already in the air, so two callers asking at once share one.
   *
   * The finished dictionary is cached below, but that only helps the caller who
   * arrives after the response. Two subscribers during startup - the pipe and
   * the bootstrap - each started their own fetch, which is why en.json was
   * downloaded twice on every first load.
   */
  private readonly inFlight = new Map<string, Observable<Record<string, string>>>();

  constructor(private http: HttpClient) {}

  /**
   * Chooses the starting language and loads what it needs. Called once from an
   * APP_INITIALIZER so the first rendered frame is already correct.
   *
   * Order of preference: an explicit choice this browser remembers, then the
   * browser's own languages, then English. A signed-in user's stored preference
   * is applied on top once their profile loads, since it is not known until
   * then.
   */
  init(): Observable<unknown> {
    const initial = this.resolveInitialLanguage();

    this.applyToDocument(initial);
    this.current.set(initial);

    // English is always loaded, whatever the language: it is what a missing
    // key falls back to.
    this.loadBundled('en').subscribe((dict) => this.fallbackDictionary.set(dict));

    return this.load(initial);
  }

  /**
   * Switches the site. Persists locally straight away; saving to the account is
   * the caller's job, because that only applies to a signed-in user.
   */
  use(code: string): Observable<unknown> {
    const normalized = this.normalize(code);

    if (normalized === this.current() && this.ready()) {
      return of(null);
    }

    this.remember(normalized);
    this.applyToDocument(normalized);
    this.current.set(normalized);

    return this.load(normalized);
  }

  /**
   * Applies a language the account has stored, without re-persisting it. Used
   * after sign-in, when the server's answer should win over whatever this
   * browser happened to remember.
   */
  applyAccountPreference(code: string | null | undefined): void {
    if (!code || !this.isSupported(code)) {
      return;
    }

    if (this.normalize(code) === this.current()) {
      return;
    }

    this.use(code).subscribe();
  }

  /**
   * The translation for a key, e.g. t('nav.home').
   *
   * A missing key falls back to English and then to the key itself, so an
   * untranslated string shows readable text rather than a blank space.
   */
  t(key: string, params?: Record<string, string | number>): string {
    const text = this.dictionary()[key] ?? this.fallbackDictionary()[key] ?? key;
    return params ? this.interpolate(text, params) : text;
  }

  /**
   * Every key under a prefix, in natural order: keysUnder('privacy.section')
   * gives privacy.section.s01, s02 ... s10 rather than s01, s10, s02.
   *
   * What lets a page be a list the admin console controls. A section added in
   * reference data (group "UI.privacy.section", name "s13") appears without a
   * release; the English fallback is included so a key that exists only there
   * is not lost while a translation loads.
   */
  keysUnder(prefix: string): string[] {
    const start = prefix.endsWith('.') ? prefix : prefix + '.';
    const keys = new Set<string>();

    for (const source of [this.fallbackDictionary(), this.dictionary()]) {
      for (const key of Object.keys(source)) {
        if (key.startsWith(start)) {
          keys.add(key);
        }
      }
    }

    return [...keys].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  }

  /** Whether a key holds markup rather than plain text. */
  isHtml(key: string): boolean {
    return this.htmlKeys().has(key);
  }

  /**
   * A stored place name, translated for display. Unknown names come back
   * unchanged, which is right for a street nobody has translated and for every
   * name while the map is still loading.
   */
  place(name: string | null | undefined): string {
    const value = String(name ?? '').trim();
    return value ? this.placeNames()[value] ?? value : '';
  }

  /**
   * Translates each comma-separated part of an address line, which arrives
   * pre-joined as "Level 6, 183 Pitipana Road, Kalaoya, Southern, Sri Lanka".
   */
  placeLine(line: string | null | undefined): string {
    const value = String(line ?? '').trim();

    if (!value) {
      return '';
    }

    return value
      .split(',')
      .map((part) => this.place(part.trim()))
      .join(', ');
  }

  /** A lookup list in the current language, e.g. list('PropertyType'). */
  list(group: string): ReferenceItem[] {
    return this.referenceGroups()[group] ?? [];
  }

  /**
   * The label for one enum value. Accepts the number or the name, because
   * different endpoints send different ones.
   */
  label(group: string, value: number | string | null | undefined): string {
    if (value === null || value === undefined || value === '') {
      return '';
    }

    const items = this.list(group);
    const match =
      typeof value === 'number'
        ? items.find((i) => i.value === value)
        : items.find((i) => i.name?.toLowerCase() === String(value).toLowerCase());

    // Falling back to the raw name keeps a screen readable before the bundle
    // arrives, rather than blanking every status on the page.
    return match?.label ?? String(value);
  }

  isSupported(code: string): boolean {
    return this.languages().some((l) => l.code === this.normalize(code));
  }

  // ---------- loading ----------

  /**
   * Paints from what is already on the device, then reconciles with the server.
   * The subscriber is released as soon as there are words on screen; the
   * network call finishes in the background.
   */
  private load(code: string): Observable<unknown> {
    this.ready.set(false);

    return this.loadBundled(code).pipe(
      tap((shipped) => {
        const cached = this.readCache(code);

        // Shipped first, cached over the top: the cached copy is newer, but the
        // shipped one guarantees that a key added in this release exists even
        // if the cache predates it.
        this.dictionary.set({ ...shipped, ...(cached?.content ?? {}) });

        if (cached) {
          this.applyBootstrap(cached, shipped, { persist: false });
        }

        this.ready.set(true);
      }),
      tap(() => this.fetchBootstrap(code))
    );
  }

  /** The copy that ships with the app. Always present, never stale-blocking. */
  private loadBundled(code: string): Observable<Record<string, string>> {
    const already = this.bundled.get(code);

    if (already) {
      return of(already);
    }

    const pending = this.inFlight.get(code);

    if (pending) {
      return pending;
    }

    const request = this.http.get<Record<string, unknown>>(`assets/i18n/${code}.json`).pipe(
      map((raw) => this.flatten(raw)),
      tap((dict) => this.bundled.set(code, dict)),
      catchError(() => {
        // A missing bundled file is a packaging problem, not a reason to show a
        // blank page: every key then falls through to English or the server.
        console.warn(`No bundled dictionary for "${code}"`);
        return of<Record<string, string>>({});
      }),
      finalize(() => this.inFlight.delete(code)),
      shareReplay({ bufferSize: 1, refCount: false })
    );

    this.inFlight.set(code, request);

    return request;
  }

  /**
   * One request for the wording, the lookup lists, the place names and the
   * language list. Sends the version already held, so an unchanged response is
   * a 304 with no body.
   */
  private fetchBootstrap(code: string): void {
    // No version parameter. The endpoint sends an ETag, so the browser
    // revalidates on its own and hands back the cached body as a normal 200 -
    // the saving is the same and nothing has to reason about 304.
    //
    // Asking for it explicitly was worse than useless: HttpClient treats any
    // non-2xx as a failure, so a 304 arrived as an error, and the global error
    // interceptor showed "Something unexpected happened!" on every single page
    // load - for a response that meant nothing had gone wrong at all.
    this.http
      .get<any>(`${environment.addressUrl}localization/bootstrap?language=${code}`)
      .pipe(catchError(() => of(null)))
      .subscribe((response) => {
        const bootstrap: Bootstrap | undefined = response?.responseBody?.content;

        if (!bootstrap?.content) {
          return;
        }

        // Ignore a response for a language the user has since switched away
        // from, or it would overwrite the one now on screen.
        if (this.normalize(bootstrap.language) !== this.current()) {
          return;
        }

        this.applyBootstrap(bootstrap, this.bundled.get(code) ?? {}, { persist: true });
      });
  }

  private applyBootstrap(
    bootstrap: Bootstrap,
    shipped: Record<string, string>,
    options: { persist: boolean }
  ): void {
    // Server over shipped: the database is authoritative for wording, and the
    // shipped copy only fills keys the server has never heard of.
    this.dictionary.set({ ...shipped, ...bootstrap.content });
    this.htmlKeys.set(new Set(bootstrap.htmlKeys ?? []));
    this.referenceGroups.set(bootstrap.groups ?? {});
    this.placeNames.set(bootstrap.placeNames ?? {});

    if (bootstrap.languages?.length) {
      this.languages.set(bootstrap.languages);
    }

    if (options.persist) {
      this.writeCache(bootstrap);
    }

    this.ready.set(true);
  }

  // ---------- local cache ----------

  private readCache(code: string): Bootstrap | null {
    try {
      const raw = localStorage.getItem(CACHE_PREFIX + code);
      return raw ? (JSON.parse(raw) as Bootstrap) : null;
    } catch {
      return null;
    }
  }

  private writeCache(bootstrap: Bootstrap): void {
    try {
      localStorage.setItem(CACHE_PREFIX + bootstrap.language, JSON.stringify(bootstrap));
    } catch {
      // Quota or private browsing. The site still works; it just re-fetches on
      // the next cold load instead of painting from storage.
    }
  }

  // ---------- helpers ----------

  /**
   * Nested JSON is far easier to maintain than a flat file of dotted keys, but
   * lookups want the dotted form. Flattened once on load rather than walked on
   * every call, since t() runs on every change detection pass.
   */
  private flatten(value: unknown, prefix = '', into: Record<string, string> = {}): Record<string, string> {
    if (value === null || value === undefined) {
      return into;
    }

    if (typeof value !== 'object') {
      into[prefix] = String(value);
      return into;
    }

    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
      this.flatten(child, prefix ? `${prefix}.${key}` : key, into);
    }

    return into;
  }

  /** Replaces {name} placeholders, e.g. t('advert.resultsFound', { count: 12 }). */
  private interpolate(text: string, params: Record<string, string | number>): string {
    return text.replace(/\{(\w+)\}/g, (whole, key) =>
      Object.prototype.hasOwnProperty.call(params, key) ? String(params[key]) : whole
    );
  }

  private resolveInitialLanguage(): string {
    const remembered = this.readStored();

    if (remembered && this.isKnownCode(remembered)) {
      return remembered;
    }

    // navigator.languages is ordered by preference, so the first one the site
    // speaks is the best available match.
    const browser = typeof navigator !== 'undefined' ? navigator.languages ?? [navigator.language] : [];

    for (const tag of browser) {
      const code = this.normalize(tag);

      if (this.isKnownCode(code)) {
        return code;
      }
    }

    return 'en';
  }

  /** Checked against the built-in list, because this runs before any request. */
  private isKnownCode(code: string): boolean {
    return FALLBACK_LANGUAGES.some((l) => l.code === code);
  }

  /** "si-LK" and "SI" both mean "si". */
  private normalize(tag: string): string {
    return String(tag || '')
      .trim()
      .toLowerCase()
      .split(/[-_]/)[0];
  }

  private readStored(): string | null {
    try {
      return localStorage.getItem(STORAGE_KEY);
    } catch {
      return null;
    }
  }

  private remember(code: string): void {
    try {
      localStorage.setItem(STORAGE_KEY, code);
    } catch {
      // Private browsing can refuse storage. The language still applies for
      // this visit; it just will not be remembered.
    }
  }

  /**
   * Sets lang on <html>. It is what a screen reader picks a voice from, what
   * the browser offers to translate against, and what CSS :lang() hooks into -
   * so the switch has to reach the document, not just the components.
   */
  private applyToDocument(code: string): void {
    if (typeof document === 'undefined') {
      return;
    }

    document.documentElement.setAttribute('lang', code);
  }
}
