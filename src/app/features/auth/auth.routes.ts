import { Routes } from '@angular/router';
import { LoginComponent } from './login/login.component';
import { LoggedInAuthGuard } from '../../shared/guards/loggedin.guard';
import { RegisterComponent } from './register/register.component';
import { LogoutHandlerComponent } from './logout/logout.handler.component';

export const AUTH_ROUTES: Routes = [
  {
    path: 'login',
    component: LoginComponent,
    canActivate: [LoggedInAuthGuard],
  },
  {
    path: 'logout',
    component: LogoutHandlerComponent,
  },
  {
    path: 'register',
    component: RegisterComponent,
    canActivate: [LoggedInAuthGuard],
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
