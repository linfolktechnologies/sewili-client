import { Injectable, NgZone, inject } from '@angular/core';
import { PreloadingStrategy, Route } from '@angular/router';
import { EMPTY, Observable, ReplaySubject, timer } from 'rxjs';
import { concatMap, switchMap, take } from 'rxjs/operators';

/**
 * Preloads lazy routes, but only once the first screen is done with the
 * browser.
 *
 * The app was on PreloadAllModules, which starts downloading every lazy route
 * the moment the first one has finished - in the middle of the page still
 * loading. On the home page that meant around fifty chunks arriving between
 * 3.2s and 4.9s, competing for bandwidth with the pictures the reader is
 * waiting for, and for the main thread with the code that draws them. It is
 * the reason the critical path measured 5.4s.
 *
 * Preloading is still worth having - it is what makes the second page feel
 * instant - so this keeps it and moves it out of the way:
 *
 *  - nothing starts until the browser reports it is idle (or two seconds have
 *    passed, whichever comes first), and that wait happens outside Angular so
 *    it does not hold the app from becoming stable;
 *  - routes then load one at a time rather than in a burst;
 *  - on a metered or slow connection nothing preloads at all, because there the
 *    download is a cost the reader pays for pages they may never open.
 */
@Injectable({ providedIn: 'root' })
export class IdlePreloadStrategy implements PreloadingStrategy {
  private readonly zone = inject(NgZone);

  /**
   * Routes wait here until the first screen is finished.
   *
   * A ReplaySubject rather than a plain one: the router offers every route
   * within a tick of bootstrap, long before the idle moment arrives, and a
   * plain Subject would drop all of them on the floor.
   */
  private readonly queue = new ReplaySubject<() => Observable<unknown>>();

  constructor() {
    // Nothing is taken off the queue until the browser is idle, and then only
    // one at a time, in the order the router offered them.
    this.whenIdle()
      .pipe(switchMap(() => this.queue), concatMap((load) => load()))
      .subscribe({ error: () => undefined });
  }

  preload(route: Route, load: () => Observable<unknown>): Observable<unknown> {
    if (this.shouldSkip()) {
      return EMPTY;
    }

    this.queue.next(load);

    // The router only needs to know this preload is not blocking anything.
    return EMPTY;
  }

  /**
   * A connection the reader is paying for by the megabyte, or one too slow to
   * spare the bandwidth. Chrome exposes this; other browsers get the normal
   * behaviour.
   */
  private shouldSkip(): boolean {
    const connection = (navigator as unknown as {
      connection?: { saveData?: boolean; effectiveType?: string };
    }).connection;

    if (!connection) {
      return false;
    }

    return connection.saveData === true
      || connection.effectiveType === 'slow-2g'
      || connection.effectiveType === '2g';
  }

  /** Emits on the first idle moment, or after two seconds regardless. */
  private whenIdle(): Observable<unknown> {
    return new Observable<boolean>((subscriber) => {
      // Outside Angular deliberately: a pending task in the zone keeps the
      // application from ever being reported as stable, which breaks anything
      // that waits on it.
      this.zone.runOutsideAngular(() => {
        const idle = (window as unknown as {
          requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
        }).requestIdleCallback;

        if (idle) {
          idle(() => {
            subscriber.next(true);
            subscriber.complete();
          }, { timeout: 2000 });
          return;
        }

        window.setTimeout(() => {
          subscriber.next(true);
          subscriber.complete();
        }, 2000);
      });
    }).pipe(take(1), switchMap(() => timer(0)));
  }
}
