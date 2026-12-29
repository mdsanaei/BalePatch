"""Keep the maintainer's computers and GitHub in step (run by Claude Code hooks; see "install").

  python tools/sync.py install   once on each computer: add the hooks to .claude/settings.local.json (git-ignored) and
                                 the git pre-commit check
  python tools/sync.py status    print the state
  start | prompt | stop          the hooks: at a session's start, and every 20 minutes while it is used, bring in what
                                 the other computer pushed; at the end of a turn, ask for a commit and push when
                                 something is left on this computer only

Nothing is committed, stashed or overwritten by this script: it only fast-forwards, and otherwise says what is wrong.
"""
import json, os, subprocess, sys, time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EVERY = 20 * 60
RULES = """BalePatch rules for this session (from tools/sync.py):
- After each finished change: run the tests, commit with a clear message and push to origin/main in the same turn, without being asked. Check that nothing personal is staged; the repository is public.
- A change to the extension itself also raises the last number of "version" in manifest.json (the middle one for new features) and adds a dated Persian section at the top of CHANGELOG.md. Pushing that publishes the release by itself (.github/workflows/release.yml), and the download page shows it. The user decided on 2026-12-29 that every finished change, new features included, goes to all users this way, without asking first. Use a fourth number with the heading "هنوز منتشر نشده" only when the user asks to hold a build back.
- The page's own text (docs/index.html): fix small things that became wrong in the same commit. New feature cards, pictures or a redesign are separate work: remind the user in one line and wait for an explicit order."""


def git(*args, timeout=25):
    try:
        r = subprocess.run(['git', '-C', ROOT] + list(args), capture_output=True, text=True, encoding='utf-8',
                           errors='replace', timeout=timeout, env={**os.environ, 'GIT_TERMINAL_PROMPT': '0', 'GCM_INTERACTIVE': 'never'})
        return r.returncode, r.stdout.strip(), r.stderr.strip()
    except (subprocess.TimeoutExpired, OSError) as e:
        return 1, '', str(e)


def state_file():
    return os.path.join(ROOT, git('rev-parse', '--git-common-dir')[1] or '.git', 'bp-sync.json')


def load():
    try:
        with open(state_file(), encoding='utf-8') as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def save(d):
    with open(state_file(), 'w', encoding='utf-8') as f:
        json.dump(d, f)


def counts():
    code, out, _ = git('rev-list', '--left-right', '--count', 'HEAD...origin/main')
    return [int(x) for x in out.split()] if code == 0 and out else [0, 0]


def pull():
    """Fetch and fast-forward. Returns a line to show, or ''."""
    d = load()
    d['at'] = time.time()
    save(d)
    code, _, err = git('fetch', '-q', '--tags', 'origin')
    if code:
        return 'GitHub could not be reached, so this folder may be out of date: ' + (err.splitlines() or ['?'])[-1]
    branch = git('branch', '--show-current')[1]
    if branch != 'main':
        return ''
    ahead, behind = counts()
    if not behind:
        return ''
    if ahead:
        return 'This folder and GitHub have DIVERGED (%d commits here, %d there). Merge origin/main before any other work.' % (ahead, behind)
    code, _, err = git('merge', '-q', '--ff-only', 'origin/main')
    if code:
        return ('GitHub has %d newer commits, but uncommitted changes here block the update. Settle that before any other '
                'work, without discarding anything: %s' % (behind, err[:600]))
    return 'Updated from GitHub (%d commits): %s. Tell the user to reload the extension in chrome://extensions.' % (
        behind, git('log', '--oneline', '-%d' % min(behind, 5))[1].replace('\n', '; '))


def left_behind():
    """What exists only on this computer, as lines."""
    out = []
    dirty = git('status', '--porcelain')[1]
    if dirty:
        out.append('uncommitted files:\n' + '\n'.join(dirty.splitlines()[:30]))
    if git('branch', '--show-current')[1] == 'main' and counts()[0]:
        out.append('%d commits not pushed to origin/main' % counts()[0])
    try:
        with open(os.path.join(ROOT, 'manifest.json'), encoding='utf-8') as f:
            v = json.load(f)['version']
        if git('rev-parse', '-q', '--verify', 'refs/tags/v' + v)[0] == 0 and git('diff', '--quiet', 'v' + v, '--', 'src', 'icons', 'manifest.json')[0]:
            out.append('the extension changed since release %s but manifest.json still has that version' % v)
    except (OSError, ValueError, KeyError):
        pass
    return out


def stop():
    try:
        again = json.load(sys.stdin).get('stop_hook_active')
    except ValueError:
        again = False
    left = left_behind()
    d = load()
    sig = '\n'.join(left) + git('diff', 'HEAD', '--shortstat')[1]
    if not left or again or d.get('asked') == sig:  # asked once for each state, so an ordinary question is not held up
        return
    d['asked'] = sig
    save(d)
    print(json.dumps({'decision': 'block', 'reason': 'Not on GitHub yet: ' + '; '.join(left)
          + '\n\nIf this is finished work, commit and push it now. If it is unfinished, belongs to another running session, '
            'or the user asked to hold it, leave it and say so in one line.\n\n' + RULES}))


def install():
    path = os.path.join(ROOT, '.claude', 'settings.local.json')
    os.makedirs(os.path.dirname(path), exist_ok=True)
    cfg = {}
    if os.path.exists(path):
        with open(path, encoding='utf-8') as f:
            cfg = json.load(f)
    hooks = cfg.setdefault('hooks', {})
    for event, mode in (('SessionStart', 'start'), ('UserPromptSubmit', 'prompt'), ('Stop', 'stop')):
        kept = [h for h in hooks.get(event, []) if 'tools/sync.py' not in json.dumps(h)]
        hooks[event] = kept + [{'hooks': [{'type': 'command', 'timeout': 60,
                                           'command': 'python "$CLAUDE_PROJECT_DIR/tools/sync.py" ' + mode}]}]
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(cfg, f, ensure_ascii=False, indent=2)
    hook = os.path.join(ROOT, '.git', 'hooks', 'pre-commit')
    if not os.path.exists(hook):
        with open(hook, 'w', encoding='utf-8', newline='\n') as f:
            f.write('#!/bin/sh\n# Refuse a commit that tools/release.py finds broken.\nexec python tools/release.py --check\n')
        os.chmod(hook, 0o755)
    print('installed on this computer. ' + (pull() or 'Up to date with GitHub.'))


def main():
    mode = sys.argv[1] if len(sys.argv) > 1 else 'status'
    if hasattr(sys.stdout, 'reconfigure'):
        sys.stdout.reconfigure(encoding='utf-8')
    if mode == 'install':
        install()
    elif mode == 'start':
        print(pull() or 'BalePatch folder is up to date with GitHub.')
        print(RULES)
    elif mode == 'prompt':
        if time.time() - load().get('at', 0) > EVERY:
            msg = pull()
            if msg:
                print(msg)
    elif mode == 'stop':
        stop()
    else:
        print(pull() or 'Nothing new on GitHub.')
        print('\n'.join(left_behind()) or 'Everything here is on GitHub.')


if __name__ == '__main__':
    main()
