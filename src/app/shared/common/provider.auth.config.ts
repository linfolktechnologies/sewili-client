import { GoogleLoginProvider } from '@abacritt/angularx-social-login';

export function provideGoogleLoginProvider(): GoogleLoginProvider {
  return new GoogleLoginProvider(
    '286802370442-9mb7223chsh0hb3rt6jkp533kv9f7erh.apps.googleusercontent.com'
  );
}
