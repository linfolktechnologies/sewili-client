// This file can be replaced during build by using the `fileReplacements` array.
// `ng build --prod` replaces `environment.ts` with `environment.prod.ts`.
// The list of file replacements can be found in `angular.json`.

export const environment = {
  production: false,
  googleClientId: '286802370442-3vuhnikosm2fbtk1l3of0lr814n0urma.apps.googleusercontent.com',
  facebookAppId: '',
  baseUrl: 'https://api.sewili.com/auth-api/',
  authUrl: 'https://api.sewili.com/auth-api/',
  advertUrl: 'https://api.sewili.com/advert-api/',
  propertyUrl: 'https://api.sewili.com/property-api/',
  addressUrl: 'https://api.sewili.com/addressbook-api/',
  mediaUrl: 'https://api.sewili.com/media-api/',
  userUrl: 'https://api.sewili.com/user-api/',
  // Notifications and messages: one service, because they are the same
  // thing to the person receiving them.
  notificationUrl: 'https://api.sewili.com/notification-api/',
  schedulingUrl: 'https://api.sewili.com/scheduling-api/',
  // The agency console endpoints live behind the admin API, which the
  // public site now reaches for the agent dashboard section.
  adminUrl: 'https://api.sewili.com/admin-api/',
  paymentUrl: 'https://api.sewili.com/payment-api/',
  hubUrl: 'https://localhost:5001/hubs/',
  dockerUrl: 'https://localhost:8081/api/',
  dockerHubUrl: 'https://localhost:8081/hubs/',
  encryptionKey: 'e0dc1397-9cab-4bf9-a4df-8330c724e3d2',
  // Never put OAuth client secrets in Angular; keep them on the backend only.
};

/*
 * For easier debugging in development mode, you can import the following file
 * to ignore zone related error stack frames such as `zone.run`, `zoneDelegate.invokeTask`.
 *
 * This import should be commented out in production mode because it will have a negative impact
 * on performance if an error is thrown.
 */
// import 'zone.js/dist/zone-error';  // Included with Angular CLI.
