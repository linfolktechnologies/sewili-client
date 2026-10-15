export const environment = {
  production: true,
  googleClientId: '286802370442-3vuhnikosm2fbtk1l3of0lr814n0urma.apps.googleusercontent.com',
  facebookAppId: '',
  // Store listings for the mobile apps. Empty until they are published; the
  // homepage shows the buttons as "Coming soon" until a link is set here.
  appStoreUrl: '',
  playStoreUrl: 'https://play.google.com/store/apps/details?id=com.sewili.app',
  baseUrl: 'http://localhost:8080/auth-api/',
  authUrl: 'http://localhost:8080/auth-api/',
  advertUrl: 'https://api.sewili.com/advert-api/',
  propertyUrl: 'https://api.sewili.com/property-api/',
  addressUrl: 'https://api.sewili.com/addressbook-api/',
  mediaUrl: 'https://api.sewili.com/media-api/',
  userUrl: 'https://api.sewili.com/user-api/',
  // Notifications and messages: one service, because they are the same
  // thing to the person receiving them.
  notificationUrl: 'https://api.sewili.com/notification-api/',
  schedulingUrl: 'https://api.sewili.com/scheduling-api/',
  paymentUrl: 'https://api.sewili.com/payment-api/',
  hubUrl: 'https://localhost:5001/hubs/',
  dockerUrl: 'https://localhost:8081/api/',
  dockerHubUrl: 'https://localhost:8081/hubs/',
  encryptionKey: 'e0dc1397-9cab-4bf9-a4df-8330c724e3d2',
  // Never put OAuth client secrets in Angular; keep them on the backend only.
};
