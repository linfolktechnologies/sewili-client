import { Routes } from '@angular/router';
import { LoginComponent } from './features/auth/login.component';
import { HomeComponent } from './features/home/home.component';
import { LoggedInAuthGuard } from './shared/guards/loggedin.guard';
import { NotLoggedInAuthGuard } from './shared/guards/not-loggedin.guard';

export const appRoutes: Routes = [
  //{ path: '', redirectTo: 'auth', pathMatch: 'full' }, // Default route
  //{ path: 'login', component: LoginComponent },
  //{ path: 'register', component: RegisterComponent },
  {
    path: '', // Example for an authenticated route
    loadChildren: () =>
      import('./features/auth/auth.routes').then((m) => m.AUTH_ROUTES),
  },
  {
    path: 'home',
    component: HomeComponent,
  }, // Wildcard route for 404
  {
    path: 'property',
    loadChildren: () =>
      import('./features/property/property.routes').then(
        (m) => m.PROPERTY_ROUTES
      ),
  },
  {
    path: '**', // Example for an authenticated route
    component: HomeComponent,
  },
];
