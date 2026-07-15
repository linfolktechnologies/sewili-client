import { GoogleLoginProvider } from '@abacritt/angularx-social-login';
import { environment } from '../../../environments/environment';

export function provideGoogleLoginProvider(): GoogleLoginProvider {
  return new GoogleLoginProvider(environment.googleClientId);
}
