import { ApplicationConfig } from '@angular/core';
import { provideRouter } from '@angular/router';
import { routes } from './app.routes';
import { provideAnimations } from '@angular/platform-browser/animations';
import { ReactiveFormsModule } from '@angular/forms';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { httpAuthInterceptor } from './core/interceptors/http.interceptor';
import { provideToastr } from 'ngx-toastr';
import {
  GoogleLoginProvider,
  SocialAuthService,
  SocialAuthServiceConfig,
} from '@abacritt/angularx-social-login';
import { CommonService } from './shared/common/common.service';
import { GlobalService } from './shared/common/global.service';
import { EncryptionService } from './shared/common/encryption.service';
import { UserService } from './features/user-profile/user.service';
export const appConfig: ApplicationConfig = {
  providers: [
    ReactiveFormsModule,
    provideHttpClient(withInterceptors([httpAuthInterceptor])),
    provideToastr(),
    provideAnimations(), 
    provideRouter(routes),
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
