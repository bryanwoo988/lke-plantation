// Firebase settings for this app. Fill these in once the Firebase project exists
// (Firebase console → Project settings → Your apps → Web app → firebaseConfig).
// These values are not secret: every web app sends them to the browser.
// While FIREBASE_CONFIG is null, both apps open in demo mode with sample trees and no login.
window.FIREBASE_CONFIG = null;
// window.FIREBASE_CONFIG = { apiKey: "...", authDomain: "xxx.firebaseapp.com", projectId: "xxx", storageBucket: "xxx.firebasestorage.app", appId: "..." };

// Region of the Cloud Functions (login by SMS code). Must match functions/index.js.
window.FUNCTIONS_REGION = 'asia-southeast1';

// App version shown on the version page; bump together with CACHE in each sw.js and CHANGELOG.md.
window.APP_VERSION = '1.0.0';

// Phone notifications (Firebase console → Project settings → Cloud Messaging → Web Push certificates → Key pair).
// Not secret. While null, the apps only show notices inside the app.
window.FCM_VAPID_KEY = null;
