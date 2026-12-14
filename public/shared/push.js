// Phone notifications through Firebase Cloud Messaging. The server (functions/index.js) sends one for each
// new notice; this file only asks the phone for permission and saves the phone's token on the person.
(function () {
  const ok = () => !DP.demo && window.FCM_VAPID_KEY && 'Notification' in window && 'serviceWorker' in navigator && firebase.messaging && location.protocol === 'https:';
  async function token() {
    const reg = await navigator.serviceWorker.ready;
    const tk = await firebase.messaging().getToken({vapidKey: window.FCM_VAPID_KEY, serviceWorkerRegistration: reg});
    if (tk && App.user) await DPStore.set('users', App.user.uid, {pushTokens: DPStore.union(tk)});
    return tk;
  }
  window.DPPush = {
    supported: () => !!ok(),
    state: () => ok() ? Notification.permission : 'unsupported',
    // on start: only refresh the token when the person already said yes (never asks by itself)
    init() { if (ok() && Notification.permission === 'granted') token().catch(() => {}); },
    // from the profile page button
    async enable() {
      if (!ok()) return 'unsupported';
      const p = await Notification.requestPermission();
      if (p === 'granted') await token();
      return p;
    },
  };
})();
