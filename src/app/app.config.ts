import {
  ApplicationConfig,
  NO_ERRORS_SCHEMA,
  Provider,
  provideZoneChangeDetection,
} from '@angular/core';
import { provideRouter } from '@angular/router';

import { appRoutes } from './app.routes';
import {
  provideClientHydration,
  withEventReplay,
} from '@angular/platform-browser';
import {
  provideHttpClient,
  withFetch,
  withInterceptors,
} from '@angular/common/http';
import { CommonService } from './shared/common/common.service';
import { GlobalService } from './shared/common/global.service';
import { EncryptionService } from './shared/common/encryption.service';
import { UserService } from './features/user-profile/user.service';
import { provideGoogleLoginProvider } from './shared/common/provider.auth.config';
import {
  GoogleLoginProvider,
  SocialAuthService,
  SocialAuthServiceConfig,
} from '@abacritt/angularx-social-login';
import { provideToastr, ToastrModule } from 'ngx-toastr';
import { FormGroup, ReactiveFormsModule } from '@angular/forms';
import { httpAuthInterceptor } from './core/interceptors/http.interceptor';
import { provideAnimations } from '@angular/platform-browser/animations';

export const appConfig: ApplicationConfig = {
  providers: [
    ReactiveFormsModule,
    provideHttpClient(withInterceptors([httpAuthInterceptor])),
    provideToastr(),
    provideAnimations(), 
    provideRouter(appRoutes),
    {
      provide: 'SocialAuthServiceConfig',
      useValue: {
        autoLogin: false,
        providers: [
          {
            id: GoogleLoginProvider.PROVIDER_ID,
            provider: new GoogleLoginProvider(
              '286802370442-9mb7223chsh0hb3rt6jkp533kv9f7erh.apps.googleusercontent.com',
              {
                oneTapEnabled: false,
              }
            ),
          },
        ],
      } as SocialAuthServiceConfig,
    },
    // Include all other services you use
    CommonService,
    GlobalService,
    EncryptionService,
    UserService,
    SocialAuthService,
  ],
};
