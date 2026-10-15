// This file can be replaced during build by using the `fileReplacements` array.
// `ng build --prod` replaces `environment.ts` with `environment.prod.ts`.
// The list of file replacements can be found in `angular.json`.

export const environment = {
  // True, at last. This file is what a production build ships and it has been
  // claiming to be a development one. Nothing reads the flag today, so this
  // corrects a statement rather than a behaviour - but the first thing that
  // does read it would have been told the wrong answer.
  production: true,
  googleClientId: '286802370442-3vuhnikosm2fbtk1l3of0lr814n0urma.apps.googleusercontent.com',
  facebookAppId: '',
  // Store listings for the mobile apps. Empty until they are published; the
  // homepage shows the buttons as "Coming soon" until a link is set here.
  appStoreUrl: '',
  playStoreUrl: 'https://play.google.com/store/apps/details?id=com.sewili.app',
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
  // Pointed at localhost in a production build, which cannot have worked from
  // a visitor's browser. Read by nothing at the moment - so this is dead
  // config corrected rather than a bug fixed - and the gateway has no /hubs
  // route today either. Whoever wires SignalR up will need to add one.
  hubUrl: 'https://api.sewili.com/hubs/',
  dockerUrl: 'https://api.sewili.com/api/',
  dockerHubUrl: 'https://api.sewili.com/hubs/',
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
