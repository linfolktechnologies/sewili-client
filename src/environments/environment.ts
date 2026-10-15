// The development environment: the local Docker stack, through the API gateway.
//
// Every address goes to localhost:8080, which is the YARP gateway from
// docker-compose (YARP_GATEWAY_PORT). The gateway is what knows where each
// service lives, so a client never names a service port directly - and the
// path prefix it matches on (/auth-api/, /advert-api/, ...) is the same one
// production uses, which is what lets one set of service code work against
// both.
//
// These were all https://api.sewili.com for a while, which meant running
// locally talked to production: new endpoints answered 404 because the
// deployed build did not have them yet, and any experiment ran against real
// data. Production addresses belong in environment.prod.ts, which angular.json
// swaps in for the production configuration and nowhere else.

export const environment = {
  production: false,
  googleClientId: '286802370442-3vuhnikosm2fbtk1l3of0lr814n0urma.apps.googleusercontent.com',
  facebookAppId: '',
  // Store listings for the mobile apps. Empty until they are published; the
  // homepage shows the buttons as "Coming soon" until a link is set here.
  appStoreUrl: '',
  playStoreUrl: 'https://play.google.com/store/apps/details?id=com.sewili.app',
  baseUrl: 'http://localhost:8080/auth-api/',
  authUrl: 'http://localhost:8080/auth-api/',
  advertUrl: 'http://localhost:8080/advert-api/',
  propertyUrl: 'http://localhost:8080/property-api/',
  addressUrl: 'http://localhost:8080/addressbook-api/',
  mediaUrl: 'http://localhost:8080/media-api/',
  userUrl: 'http://localhost:8080/user-api/',
  // Notifications and messages: one service, because they are the same
  // thing to the person receiving them.
  notificationUrl: 'http://localhost:8080/notification-api/',
  schedulingUrl: 'http://localhost:8080/scheduling-api/',
  // The agency console endpoints live behind the admin API, which the
  // public site now reaches for the agent dashboard section.
  adminUrl: 'http://localhost:8080/admin-api/',
  paymentUrl: 'http://localhost:8080/payment-api/',
  // Read by nothing at the moment. Kept so the shape of this object matches
  // environment.prod.ts - a key present in one file and missing from the other
  // is a build that compiles here and fails there.
  hubUrl: 'http://localhost:8080/hubs/',
  dockerUrl: 'http://localhost:8080/api/',
  dockerHubUrl: 'http://localhost:8080/hubs/',
  encryptionKey: 'e0dc1397-9cab-4bf9-a4df-8330c724e3d2',
  mapsAPIKey: 'AIzaSyBs-2sUOUlMRz_GHKGQLD93dHVyrrKamcM'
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
