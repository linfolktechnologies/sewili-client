import { Routes } from '@angular/router';
import { LoginComponent } from './login.component';
import { LoggedInAuthGuard } from '../../shared/guards/loggedin.guard';
import { RegisterComponent } from './register/register.component';

export const AUTH_ROUTES: Routes = [
  {
    path: 'login',
    component: LoginComponent,
    canActivate: [LoggedInAuthGuard],
  },
  {
    path: 'register',
    component: RegisterComponent,
    canActivate: [LoggedInAuthGuard],
  },
  //{ path: 'register', component: RegisterComponent },
  //{ path: 'forgot-password', component: ForgotPasswordComponent },
];
