// Workers app (workers + managers): big buttons for today's work; managers also get checking, problems and garden pages.
window.APP_CFG = {
  name: 'workers',
  sub: 'app_workers',
  langs: ['zh-Hans', 'zh-Hant', 'en', 'ms', 'my', 'id', 'vi', 'th', 'km', 'bn', 'ne'],
  nav: [
    {id: 'home', group: 'g_overview'}, {id: 'mine', group: 'g_overview'}, {id: 'news', group: 'g_overview'},
    {id: 'tasks', group: 'g_work'}, {id: 'problems', group: 'g_work'}, {id: 'report', group: 'g_work'}, {id: 'team', group: 'g_work'},
    {id: 'map', group: 'g_garden'}, {id: 'measure', group: 'g_garden'}, {id: 'stock', group: 'g_garden'},
    {id: 'rank', group: 'g_reports'}, {id: 'yield', group: 'g_reports'},
  ],
  dock: ['home', 'mine', 'report', 'news', 'map'],
  dockFor: u => DP.isManager(u) ? ['home', 'tasks', 'report', 'problems', 'more'] : ['home', 'mine', 'report', 'news', 'map'],
  fab: () => ({id: 'report', icon: 'bug'}),
  home: () => 'home',
  allow: () => true,
  changelogPopup: false,
  login: () => ({
    langs: APP_CFG.langs,
    get sub() { return DP.t('app_workers'); },
    get heroTitle() { return DP.t('loginHeroWork'); },
    get heroText() { return DP.t('loginTextWork'); },
    get feats() { return [['tasks', DP.t('featTasks')], ['pin', DP.t('featGps')], ['globe', DP.t('featLangs')], ['wifiOff', DP.t('featOffline')]]; },
  }),
};
