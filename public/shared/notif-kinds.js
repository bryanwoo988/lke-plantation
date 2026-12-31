// Every kind of notice, who it can go to and the company defaults (Settings > 通知 can change them).
// Read by the apps (settings pages, the bell) and by the server (functions/notif-kinds.js is an exact copy:
// the deploy fails when the two differ).
//   cell value per role: 'off' = this role does not get it at all, 'on' = gets it and may switch the phone alert off,
//   'must' = gets it and cannot switch the phone alert off. The bell list always keeps every notice a person gets.
//   roles: who can be a receiver at all (the settings table shows only these). Super Admin uses the management column.
(function (root) {
  const ROLES = ['worker', 'manager', 'management'];
  const KINDS = [
    // work
    {id: 'taskNew', group: 'work', roles: ROLES, def: {worker: 'must', manager: 'on', management: 'on'}},
    // a change to work (dates, longer/shorter, block, trees, people, note) or cancelling it (Bryan 12-18): the workers on it
    // and the garden's managers must get it (lock: the table can't change that); management and Super Admin get it
    // while the company switch 'mgmtChanges' is on (on unless switched off)
    {id: 'taskChanged', group: 'work', roles: ROLES, def: {worker: 'must', manager: 'must', management: 'on'}, lock: ['worker', 'manager'], sw: 'mgmtChanges'},
    // a manager's own short reminder to the workers of a task (Bryan 12-18): always reaches the phone
    {id: 'remind', group: 'work', roles: ROLES, def: {worker: 'must', manager: 'must', management: 'must'}, lock: ROLES},
    // a message under a task: everyone who follows that task (not must)
    {id: 'taskMsg', group: 'work', roles: ROLES, def: {worker: 'on', manager: 'on', management: 'on'}},
    {id: 'chatReact', group: 'work', roles: ROLES, def: {worker: 'on', manager: 'on', management: 'on'}},
    // a private message from one person to another (Bryan 12-19)
    {id: 'dm', group: 'work', roles: ROLES, def: {worker: 'on', manager: 'on', management: 'on'}},
    {id: 'taskCancelled', group: 'work', roles: ROLES, def: {worker: 'must', manager: 'must', management: 'on'}, lock: ['worker', 'manager'], sw: 'mgmtChanges'},
    {id: 'taskReturned', group: 'work', roles: ROLES, def: {worker: 'must', manager: 'on', management: 'on'}},
    {id: 'taskApproved', group: 'work', roles: ROLES, def: {worker: 'on', manager: 'on', management: 'on'}},
    {id: 'todayWork', group: 'work', roles: ROLES, def: {worker: 'on', manager: 'on', management: 'off'}},
    // checking work (management: only tasks they gave out, unless "all tasks" is on)
    {id: 'taskSubmitted', group: 'check', roles: ['manager', 'management'], def: {manager: 'on', management: 'on'}},
    {id: 'taskOverdue', group: 'check', roles: ROLES, def: {worker: 'on', manager: 'on', management: 'on'}},
    {id: 'reviewWaiting', group: 'check', roles: ['manager', 'management'], def: {manager: 'on', management: 'on'}},
    // the field
    {id: 'problemNew', group: 'field', roles: ['manager', 'management'], def: {manager: 'must', management: 'on'}},
    {id: 'problemDone', group: 'field', roles: ROLES, def: {worker: 'on', manager: 'on', management: 'on'}},
    {id: 'review', group: 'field', roles: ['manager', 'management'], def: {manager: 'off', management: 'on'}},
    {id: 'reviewDone', group: 'field', roles: ROLES, def: {worker: 'on', manager: 'on', management: 'on'}},
    {id: 'measureOut', group: 'field', roles: ['manager', 'management'], def: {manager: 'on', management: 'on'}},
    // a rain gauge reading filled in (Bryan 12-31): the garden's managers, management and Super Admin, one notice for each
    {id: 'rainNew', group: 'field', roles: ['manager', 'management'], def: {manager: 'on', management: 'on'}},
    {id: 'lowStock', group: 'field', roles: ['manager', 'management'], def: {manager: 'on', management: 'on'}},
    // news
    {id: 'announce', group: 'news', roles: ROLES, def: {worker: 'on', manager: 'on', management: 'on'}},   // a pinned one is always 'must'
    {id: 'postNew', group: 'news', roles: ['manager', 'management'], def: {manager: 'off', management: 'on'}},
    // Super Admin only
    {id: 'loginFail', group: 'system', roles: [], only: 'superadmin'},
    {id: 'smsLow', group: 'system', roles: [], only: 'superadmin'},
  ];
  // notices that follow another kind's setting
  const ALIAS = {taskRemoved: 'taskCancelled', workMoved: 'taskChanged'};
  const GROUPS = ['work', 'check', 'field', 'news', 'system'];
  const DEFAULTS = {mgmtAll: false, mgmtChanges: true, morning: '07:00', quiet: {on: true, from: '22:00', to: '06:00'}, smsLowAt: 5};
  const kindOf = id => KINDS.find(k => k.id === (ALIAS[id] || id)) || null;
  const roleCol = role => role === 'superadmin' ? 'management' : role;
  // the company setting for one kind and one role: 'off' | 'on' | 'must'
  function cell(cfg, kindId, role) {
    const k = kindOf(kindId); if (!k) return 'on';
    if (k.only) return role === k.only ? 'on' : 'off';
    const col = roleCol(role); if (!k.roles.includes(col)) return 'off';
    if (k.lock && k.lock.includes(col)) return 'must';
    if (k.sw && col === 'management') return cfg && cfg[k.sw] === false ? 'off' : 'on';
    const v = cfg && cfg.cells && cfg.cells[k.id] && cfg.cells[k.id][col];
    return ['off', 'on', 'must'].includes(v) ? v : (k.def[col] || 'off');
  }
  // what one person gets for one notice: null (nothing), {push: true|false, must}
  function forPerson(cfg, kindId, user, data) {
    if (!user || user.active === false) return null;
    const c = cell(cfg, kindId, user.role), own = !!(data && data.own);   // own: the work they gave out (always told, as must)
    if (c === 'off' && !own) return null;
    const must = c === 'must' || own || (kindId === 'announce' && !!(data && data.pin));
    const k = kindOf(kindId), off = Array.isArray(user.notifOff) ? user.notifOff : [];
    return {must, push: must || !off.includes(k.id)};
  }
  // quiet hours: is this minute of the day (0..1439) inside them
  const mins = s => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(s || '')); return m ? (+m[1] % 24) * 60 + (+m[2] % 60) : null; };
  function inQuiet(q, minuteOfDay) {
    if (!q || !q.on) return false;
    const a = mins(q.from), b = mins(q.to); if (a == null || b == null || a === b) return false;
    return a < b ? minuteOfDay >= a && minuteOfDay < b : minuteOfDay >= a || minuteOfDay < b;
  }
  const quietOf = user => (user && user.quiet && typeof user.quiet === 'object') ? user.quiet : DEFAULTS.quiet;
  const api = {ROLES, KINDS, ALIAS, GROUPS, DEFAULTS, kindOf, roleCol, cell, forPerson, inQuiet, quietOf, mins};
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.DPNotif = api;
})(typeof window !== 'undefined' ? window : this);
