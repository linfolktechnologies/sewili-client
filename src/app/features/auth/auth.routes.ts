import { Routes } from '@angular/router';
import { LoginComponent } from './login/login.component';
import { LoggedInAuthGuard } from '../../shared/guards/loggedin.guard';
import { LogoutHandlerComponent } from './logout/logout.handler.component';

export const AUTH_ROUTES: Routes = [
  {
    // Deliberately not behind LoggedInAuthGuard, which sends a signed-in
    // visitor away from auth pages. The whole point of this one is that the
    // person IS signed in and may go nowhere else.
    path: 'verify-email',
    loadComponent: () =>
      import('./verify-email/verify-email.component').then((m) => m.VerifyEmailComponent),
  },
  {
    // The code prompt after a password, for an account that already has an
    // authenticator. Not guarded: there is deliberately no session yet.
    path: 'mfa-challenge',
    loadComponent: () =>
      import('./mfa-challenge/mfa-challenge.component').then((m) => m.MfaChallengeComponent),
  },
  {
    // Not behind LoggedInAuthGuard, for the same reason verify-email is not:
    // the whole point is that the person is signed in and has one step left.
    path: 'mfa-setup',
    loadComponent: () =>
      import('./mfa-setup/mfa-setup.component').then((m) => m.MfaSetupComponent),
  },
  {
    path: 'login',
    component: LoginComponent,
    canActivate: [LoggedInAuthGuard],
  },
  {
    path: 'logout',
    component: LogoutHandlerComponent,
  },
  // Forwarded, not served.
  //
  // This used to render features/auth/register, whose form carries no
  // formGroup, whose inputs carry no formControlName and whose Register button
  // does nothing but preventDefault. It looked like a signup page and could not
  // sign anybody up. The real one - the four step wizard that handles private
  // sellers, agents with an auth code and agents without - has always lived at
  // /auth-signup, which is where the sign in page sends people.
  //
  // Kept as a redirect rather than removed because the address is in the wild:
  // the navbar pointed at it until now, and browsers have it in their history.
  {
    path: 'register',
    redirectTo: '/auth-signup',
    pathMatch: 'full',
  },

  // Agency invitations were emailed pointing here for a while, against a route
  // that never existed. The links are already in people's inboxes and cannot be
  // recalled, so they are forwarded rather than left showing "cannot match any
  // routes". Query parameters - the invitation token - carry across.
  {
    path: 'signup',
    redirectTo: '/auth-signup',
    pathMatch: 'full',
  },

  // Where an out-of-date invitation link lands. Not guarded by
  // LoggedInAuthGuard: somebody already signed in can arrive here from a link
  // in their inbox, and bouncing them away would leave them without the one
  // explanation of why nothing happened.
  {
    path: 'invitation-expired',
    loadComponent: () =>
      import('./invitation-expired/invitation-expired.component').then(
        (m) => m.InvitationExpiredComponent
      ),
  },
  //{ path: 'logout', component: LoginComponent },
  //{ path: 'forgot-password', component: ForgotPasswordComponent },
];
