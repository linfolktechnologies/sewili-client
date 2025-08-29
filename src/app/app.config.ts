import { ApplicationConfig, importProvidersFrom } from '@angular/core';
import { provideRouter } from '@angular/router';
import { routes } from './app.routes';
import { provideAnimations } from '@angular/platform-browser/animations';
import { ReactiveFormsModule } from '@angular/forms';
import { HTTP_INTERCEPTORS, provideHttpClient, withInterceptors, withInterceptorsFromDi } from '@angular/common/http';
import { httpAuthInterceptor } from './core/interceptors/http.interceptor';
import { provideToastr, ToastrService } from 'ngx-toastr';
import {
  GoogleLoginProvider,
  SocialAuthService,
  SocialAuthServiceConfig,
  SocialLoginModule,
} from '@abacritt/angularx-social-login';
import { CommonService } from './shared/common/common.service';
import { GlobalService } from './shared/common/global.service';
import { EncryptionService } from './shared/common/encryption.service';
import { UserService } from './features/user-profile/user.service';
import { errorInterceptor } from './core/interceptors/error.interceptor';
import { TokenInterceptor } from './shared/interceptors/token.interceptor';
import { WithCredentialsInterceptor } from './core/interceptors/with.credentials.interceptor';
import { tokenInterceptor } from './core/interceptors/token.interceptor';
export const appConfig: ApplicationConfig = {
  providers: [
    ReactiveFormsModule,
    provideHttpClient(withInterceptors([httpAuthInterceptor])),
    provideHttpClient(withInterceptors([errorInterceptor])),
    provideHttpClient(withInterceptorsFromDi()),
    provideToastr({
      positionClass: 'toast-bottom-right',
      timeOut: 3000,
      closeButton: true,
      progressBar: true,
    }),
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
          }
        ],
      } as SocialAuthServiceConfig,
    },
    provideHttpClient(),
    {
        provide: HTTP_INTERCEPTORS,
        useClass: TokenInterceptor,
        multi: true
    },
    importProvidersFrom(SocialLoginModule),
    // Include all other services you use
    CommonService,
    GlobalService,
    EncryptionService,
    UserService,
    SocialAuthService,
    ToastrService
  ],
};
