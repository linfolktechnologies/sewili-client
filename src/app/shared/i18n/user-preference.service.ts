import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, of } from 'rxjs';
import { catchError, tap } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import { I18nService } from './i18n.service';
import { SessionRefreshService } from '../../core/auth/session-refresh.service';

/**
 * The settings stored against the account rather than the browser.
 *
 * Language lives in both places on purpose: local storage so a returning
 * visitor sees their language on the first frame, before any request has been
 * made, and the account so it follows them to a new device or survives a
 * cleared browser. The account wins when the two disagree, because it is the
 * one the person set deliberately.
 */
@Injectable({ providedIn: 'root' })
export class UserPreferenceService {
  private readonly http = inject(HttpClient);
  private readonly i18n = inject(I18nService);

  private readonly baseUrl = `${environment.userUrl}preferences/`;
  private readonly session = inject(SessionRefreshService);

  /**
   * Persists the language against the account. Never throws: a signed-out
   * visitor gets a 401 here, and that is not an error worth showing them - the
   * language has already changed on screen and is remembered locally.
   */
  saveLanguage(code: string): void {
    this.http
      .post(`${this.baseUrl}language`, { language: code })
      .pipe(catchError(() => of(null)))
      .subscribe();
  }

  /**
   * The same save, but the caller hears how it went. Used by the settings page,
   * where the person deliberately pressed Save and is owed an answer; the
   * navbar picker uses the silent version above, because a toast every time
   * someone browses languages is noise.
   */
  saveLanguageAndReport(code: string): Observable<unknown> {
    return this.http.post(`${this.baseUrl}language`, { language: code });
  }

  /**
   * Reads the account's preference and applies it. Call after sign-in: until
   * then the browser's guess is the best available, and afterwards the stored
   * choice should replace it.
   */
  loadAndApply(): Observable<unknown> {
    // Signed-in-only endpoint. Not asked for a visitor: the answer is always
    // 401, which the browser prints as a red error on every public page, and
    // the result below is exactly what the failure path already returns.
    if (!this.session.looksSignedIn()) {
      return of(null);
    }

    return this.http.get<any>(`${this.baseUrl}get`).pipe(
      tap((response) => {
        const language = response?.responseBody?.content?.language;

        if (language) {
          this.i18n.applyAccountPreference(language);
        }
      }),
      catchError(() => of(null))
    );
  }
}
