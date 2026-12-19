// Firebase settings for this app. Fill these in once the Firebase project exists
// (Firebase console → Project settings → Your apps → Web app → firebaseConfig).
// These values are not secret: every web app sends them to the browser.
// Set FIREBASE_CONFIG to null to open both apps in demo mode (sample trees, code 123456), e.g. for a preview.
window.FIREBASE_CONFIG = {
  apiKey: "AIzaSyCQ-BGqk-q1chHczQVev4zRQU8ZA541dms",
  authDomain: "lke-plantation.firebaseapp.com",
  projectId: "lke-plantation",
  storageBucket: "lke-plantation.firebasestorage.app",
  messagingSenderId: "1070618059973",
  appId: "1:1070618059973:web:1b417ca8d5e2b7dac4bcac"
};
// window.FIREBASE_CONFIG = { apiKey: "...", authDomain: "xxx.firebaseapp.com", projectId: "xxx", storageBucket: "xxx.firebasestorage.app", appId: "..." };

// Region of the Cloud Functions (login by SMS code). Must match functions/index.js.
window.FUNCTIONS_REGION = 'asia-southeast1';

// App version shown on the version page; bump together with CACHE in each sw.js and CHANGELOG.md.
window.APP_VERSION = '1.4.84';

// Phone notifications (Firebase console → Project settings → Cloud Messaging → Web Push certificates → Key pair).
// Not secret. While null, the apps only show notices inside the app.
window.FCM_VAPID_KEY = 'BGazY0T8ILqjx5_eDN0lNQVWZIiQY7luu-sRH2K2scSSULwkJgIqjSlY364DfSpgpFtB6WTq8t9a7zqplRsM8wY';
