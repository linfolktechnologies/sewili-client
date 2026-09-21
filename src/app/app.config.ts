import { APP_INITIALIZER, ApplicationConfig, importProvidersFrom } from '@angular/core';
import { provideRouter, withPreloading } from '@angular/router';
import { routes } from './app.routes';
import { provideAnimations } from '@angular/platform-browser/animations';
import { ReactiveFormsModule } from '@angular/forms';
import { HTTP_INTERCEPTORS, provideHttpClient, withInterceptors, withInterceptorsFromDi } from '@angular/common/http';
import { httpAuthInterceptor } from './core/interceptors/http.interceptor';
import { provideToastr, ToastrService } from 'ngx-toastr';
import {
  FacebookLoginProvider,
  GoogleSigninButtonModule,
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
import { SessionRefreshService, refreshSessionOnStartup } from './core/auth/session-refresh.service';
import { TokenInterceptor } from './shared/interceptors/token.interceptor';
import { WithCredentialsInterceptor } from './core/interceptors/with.credentials.interceptor';
import { tokenInterceptor } from './core/interceptors/token.interceptor';
import { environment } from '../environments/environment';
import { I18nService } from './shared/i18n/i18n.service';
import { languageInterceptor } from './shared/i18n/language.interceptor';
import { IdlePreloadStrategy } from './shared/router/idle-preload.strategy';
export const appConfig: ApplicationConfig = {
  providers: [
    ReactiveFormsModule,
    // Blocks the first render until the language is settled and its dictionary
    // is in memory. Without this the navbar paints in English and rewrites
    // itself a moment later, which reads as a bug rather than a language.
    {
      provide: APP_INITIALIZER,
      multi: true,
      deps: [I18nService],
      useFactory: (i18n: I18nService) => () => i18n.init()
    },
    // Renews an expired session before the first screen is drawn.
    //
    // A returning visitor arrives with an access token that expired while the
    // tab was closed and a refresh cookie that did not. Without this the app
    // painted as signed in, fired its opening requests, collected a 401 on each
    // and only then went looking for the refresh token - so the first thing the
    // person saw was either a flash of broken state or the sign in page. The
    // exchange happens here instead, before anything renders, and resolves
    // either way: a failure just means the app starts as a visitor.
    {
      provide: APP_INITIALIZER,
      multi: true,
      deps: [SessionRefreshService],
      useFactory: refreshSessionOnStartup
    },
    provideHttpClient(
      withInterceptors([httpAuthInterceptor, languageInterceptor, errorInterceptor]),
      withInterceptorsFromDi()
    ),
    provideToastr({
      positionClass: 'toast-bottom-right',
      timeOut: 3000,
      closeButton: true,
      progressBar: true,
    }),
    provideAnimations(), 
    // Lazy routes are still preloaded - it is what makes the second page feel
    // instant - but only once the first screen is done with the browser. See
    // IdlePreloadStrategy: PreloadAllModules was pulling fifty chunks down in
    // the middle of the page load.
    provideRouter(routes, withPreloading(IdlePreloadStrategy)),
    {
      provide: 'SocialAuthServiceConfig',
      useValue: {
        autoLogin: false,
        providers: [
          {
            id: GoogleLoginProvider.PROVIDER_ID,
            provider: new GoogleLoginProvider(
              environment.googleClientId,
              {
                oneTapEnabled: false,
              }
            ),
          },
          ...(environment.facebookAppId
            ? [
                {
                  id: FacebookLoginProvider.PROVIDER_ID,
                  provider: new FacebookLoginProvider(environment.facebookAppId),
                },
              ]
            : []),
        ],
        onError: (err) => {
          console.error('Social auth provider error:', err);
        },
      } as SocialAuthServiceConfig,
    },
    {
        provide: HTTP_INTERCEPTORS,
        useClass: TokenInterceptor,
        multi: true
    },
    importProvidersFrom(SocialLoginModule, GoogleSigninButtonModule),
    // Include all other services you use
    CommonService,
    GlobalService,
    EncryptionService,
    UserService,
    SocialAuthService,
    ToastrService
  ],
};
