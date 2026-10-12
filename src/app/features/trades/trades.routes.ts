import { Routes } from '@angular/router';
import { AuthGuard } from '../../shared/guards/auth.guard';

/**
 * Trades: the people who fix things.
 *
 * The section has two audiences and one door, which is what shapes these
 * routes. `/trades` is the door - it decides where the visitor actually
 * belongs and redirects:
 *
 *   signed out            -> /trades/login, the tradespeople's own sign-in
 *   signed in, a worker   -> /trades/me, their own profile
 *   signed in, not one    -> /trades/search, the directory
 *
 * That decision is the landing component's only job. It is a component rather
 * than a guard because the answer comes from the server - whether this account
 * has a trades profile is not something the browser knows - and a guard that
 * waits on a request blocks the route without drawing anything.
 *
 * `/trades/search` stays reachable by anybody, signed in or not. The redirect
 * is about where the menu item lands you; a link somebody was sent, or a
 * search engine result, still opens the directory, which is the whole point of
 * a directory.
 */
export const TRADES_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./trade-landing.component').then((m) => m.TradeLandingComponent)
  },
  {
    path: 'search',
    loadComponent: () =>
      import('./trade-directory.component').then((m) => m.TradeDirectoryComponent)
  },

  // The tradespeople's own sign-in and join pages.
  //
  // Their own screens rather than links to the members' ones. A mason arriving
  // at "Trades" should land somewhere plainly about trades work; the general
  // sign-in page says nothing about why they are there, and the members' join
  // wizard opens by asking whether they are founding an estate agency.
  //
  // Not a second account system, though - both post to the same endpoints. A
  // tradesperson is an ordinary member who also has a trades profile.
  {
    path: 'login',
    loadComponent: () =>
      import('./trade-login.component').then((m) => m.TradeLoginComponent)
  },
  {
    path: 'signup',
    loadComponent: () =>
      import('./trade-signup.component').then((m) => m.TradeSignupComponent)
  },

  // The address the section shipped with for a day. Forwarded rather than
  // removed: it is in browser history and may be in a link somebody sent.
  {
    path: 'join',
    redirectTo: 'login',
    pathMatch: 'full'
  },

  // A tradesperson's job requests - where their notifications send them.
  // Signed-in only: the list is theirs, and somebody arriving from an email
  // link while signed out is sent to sign in and brought back here. First of
  // the two-segment routes, so "me" is never read as a trade code.
  {
    path: 'me/jobs',
    canActivate: [AuthGuard],
    loadComponent: () =>
      import('./trade-jobs.component').then((m) => m.TradeJobsComponent)
  },

  // Reviewing somebody. Before :tradeCode, or "review" would be read as a
  // trade code - the same ordering the agency routes use.
  {
    path: ':tradeCode/review',
    loadComponent: () =>
      import('./trade-review.component').then((m) => m.TradeReviewComponent)
  },

  // Their own profile, and the form behind it. Before :tradeCode, or "me"
  // would be read as somebody's code.
  {
    path: 'me',
    loadComponent: () =>
      import('./trade-profile-edit.component').then((m) => m.TradeProfileEditComponent)
  },
  {
    path: ':tradeCode',
    loadComponent: () =>
      import('./trade-detail.component').then((m) => m.TradeDetailComponent)
  }
];
