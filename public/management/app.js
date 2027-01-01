// Management app (Super Admin + management team): which pages it has, in what order, and its phone dock.
window.APP_CFG = {
  name: 'management',
  sub: 'app_mgmt',
  langs: ['zh-Hans', 'zh-Hant', 'en', 'ms'],
  nav: [
    {id: 'dash', group: 'g_overview'}, {id: 'weather', group: 'g_overview'}, {id: 'measure', group: 'g_overview'},
    {id: 'tasks', group: 'g_work'}, {id: 'problems', group: 'g_work'}, {id: 'reviews', group: 'g_work'},
    {id: 'map', group: 'g_garden'}, {id: 'trees', group: 'g_garden'}, {id: 'locations', group: 'g_garden'}, {id: 'stock', group: 'g_garden'},
    {id: 'yield', group: 'g_reports'}, {id: 'tievs', group: 'g_reports'}, {id: 'rank', group: 'g_reports'}, {id: 'exports', group: 'g_reports'},
    {id: 'news', group: 'g_team'}, {id: 'people', group: 'g_team'}, {id: 'roles', group: 'g_team'}, {id: 'logins', group: 'g_team'}, {id: 'loginIssues', group: 'g_team'}, {id: 'audit', group: 'g_team'},
    {id: 'import', group: 'g_system'}, {id: 'templates', group: 'g_system'}, {id: 'words', group: 'g_system'}, {id: 'settings', group: 'g_system'},
  ],
  dock: ['dash', 'tasks', 'newtask', 'map', 'more'],
  fab: () => ({id: 'newtask', icon: 'plus'}),
  home: () => 'dash',
  allow: u => DP.isMgmt(u),
  changelogPopup: true,
  login: () => ({
    langs: APP_CFG.langs,
    get sub() { return DP.t('app_mgmt'); },
    get heroTitle() { return DP.t('loginHeroMgmt'); },
    get heroText() { return DP.t('loginTextMgmt'); },
    get feats() { return [['map', DP.t('featMap')], ['fruit', DP.t('featYield')], ['users', DP.t('featTeam')], ['wifiOff', DP.t('featOffline')]]; },
  }),
};
