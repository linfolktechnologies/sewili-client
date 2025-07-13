import { Routes } from '@angular/router';
import { LoginComponent } from './login/login.component';
import { LoggedInAuthGuard } from '../../shared/guards/loggedin.guard';
import { RegisterComponent } from './register/register.component';

export const AUTH_ROUTES: Routes = [
  {
    path: 'login',
    component: LoginComponent,
    canActivate: [LoggedInAuthGuard],
  },
  {
    path: 'logout',
    component: LoginComponent,
  },
  {
    path: 'register',
    component: RegisterComponent,
    canActivate: [LoggedInAuthGuard],
  },
  //{ path: 'logout', component: LoginComponent },
  //{ path: 'forgot-password', component: ForgotPasswordComponent },
];
