#!/usr/bin/env python3
"""Put the real release time on each version in public/shared/changelog.js (run by deploy.yml, not committed).

For every version the time is, in this order:
  1. the time already on the live site (a version keeps the time it first went live),
  2. for the version being deployed now: now (this runs right before the hosting upload),
  3. for older versions: when the first successful "Deploy to Firebase" run that contained
     the commit bringing that version finished (GitHub API), or else that commit's time.
Times are written in Malaysia time (+08:00); the entry's date follows the time.
"""
import datetime, json, os, re, subprocess, sys, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FILE = os.path.join(ROOT, 'public/shared/changelog.js')
MY = datetime.timezone(datetime.timedelta(hours=8))
SITE = 'https://lke-plantation.web.app/shared/changelog.js'


def sh(*a):
    return subprocess.run(a, cwd=ROOT, capture_output=True, text=True).stdout.strip()


def my(dt):
    return dt.astimezone(MY).replace(microsecond=0).isoformat()


def parse(s):
    return datetime.datetime.fromisoformat(s.replace('Z', '+00:00'))


def live_times():
    try:
        req = urllib.request.Request(SITE + '?t=' + str(datetime.datetime.now().timestamp()), headers={'Cache-Control': 'no-cache'})
        txt = urllib.request.urlopen(req, timeout=20).read().decode('utf-8')
    except Exception as e:
        print('live changelog not read:', e)
        return {}
    return dict(re.findall(r"\{v: '([^']+)', date: '[^']*', at: '([^']+)'", txt))


def deploy_runs():
    tok, repo = os.environ.get('GITHUB_TOKEN'), os.environ.get('GITHUB_REPOSITORY')
    if not tok or not repo:
        return []
    out = []
    for page in range(1, 4):
        url = f'https://api.github.com/repos/{repo}/actions/workflows/deploy.yml/runs?status=success&per_page=100&page={page}'
        try:
            req = urllib.request.Request(url, headers={'Authorization': 'Bearer ' + tok, 'Accept': 'application/vnd.github+json'})
            runs = json.load(urllib.request.urlopen(req, timeout=20)).get('workflow_runs', [])
        except Exception as e:
            print('deploy runs not read:', e)
            break
        out += runs
        if len(runs) < 100:
            break
    return sorted(out, key=lambda r: r['created_at'])


def main():
    src = open(FILE, encoding='utf-8').read()
    cur = re.search(r"APP_VERSION = '([^']+)'", open(os.path.join(ROOT, 'public/shared/config.js'), encoding='utf-8').read()).group(1)
    live = live_times()
    runs = None
    now = datetime.datetime.now(datetime.timezone.utc)

    def older(v):
        nonlocal runs
        sha = sh('git', 'log', '--reverse', '--format=%H', '-S', f"APP_VERSION = '{v}'", '--', 'public/shared/config.js').split('\n')[0]
        if not sha:
            return None
        if runs is None:
            runs = deploy_runs()
        for r in runs:
            if subprocess.run(['git', 'merge-base', '--is-ancestor', sha, r['head_sha']], cwd=ROOT).returncode == 0:
                return my(parse(r['updated_at']))
        t = sh('git', 'log', '-1', '--format=%cI', sha)
        return my(parse(t)) if t else None

    def fix(m):
        v = m.group(1)
        at = live.get(v) or (my(now) if v == cur else older(v))
        if not at:
            return m.group(0)
        print(f'{v}: {at}')
        return f"{{v: '{v}', date: '{at[:10]}', at: '{at}'"

    out = re.sub(r"\{v: '([^']+)', date: '[^']*'(?:, at: '[^']*')?", fix, src)
    open(FILE, 'w', encoding='utf-8').write(out)


if __name__ == '__main__':
    sys.exit(main())
