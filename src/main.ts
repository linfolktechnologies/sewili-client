import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { AppComponent } from './app/app.component';

bootstrapApplication(AppComponent, appConfig)
  .catch((err) => {
    console.error(err);

    // The loading screen would otherwise animate forever over an app that is
    // not coming. Say so, and offer the one thing that might help.
    document.getElementById('app-splash')?.classList.add('splash-slow');
  });
