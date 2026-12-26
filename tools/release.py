"""Build and publish a release of this extension.

  python tools/release.py --check   guard only: the manifest version and CHANGELOG.md agree (used by the pre-commit hook)
  python tools/release.py --build   guard + build dist/<Name>.zip and verify it, publish nothing
  python tools/release.py           all of the above, then create the GitHub release v<version> with the ZIP

The manifest's "version" is the only version number; everything else (the tag, the ZIP, the page, the in-extension
notice) reads it. CHANGELOG.md holds the release notes, one "## <version> — <date>" section per release, newest first.
Versions: x.Y.0 for new features or changed behaviour, x.y.Z for fixes and small additions, and a fourth number
(0.6.0.3) for test builds between releases; the section of the coming release is headed "## <x.y.z> — هنوز منتشر نشده"
until it is published, and publishing refuses a four-part version or that heading.
The ZIP always has the same name, so https://github.com/<repo>/releases/latest/download/<Name>.zip is always the newest.
"""
import json, os, re, subprocess, sys, zipfile

# ---- per-repository settings -------------------------------------------------------------------------------------
NAME = 'BalePatch'
REPO = 'mdsanaei/BalePatch'
SRC = '.'                    # folder holding manifest.json
INCLUDE = ['manifest.json', 'icons', 'src']   # what goes into the ZIP, relative to SRC
EXTRA = ['LICENSE', 'THIRD_PARTY_NOTICES.md']   # files from the repository root copied beside them
# -------------------------------------------------------------------------------------------------------------------

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def fail(msg):
    print('RELEASE CHECK FAILED: ' + msg)
    sys.exit(1)


def vtuple(v):
    if not re.fullmatch(r'\d+(\.\d+)*', v or ''):
        return None
    t = [int(x) for x in v.split('.')]
    return tuple(t + [0] * (4 - len(t)))


def manifest_version():
    with open(os.path.join(ROOT, SRC, 'manifest.json'), encoding='utf-8') as f:
        v = json.load(f).get('version', '')
    if not vtuple(v):
        fail('manifest.json has no readable "version": %r' % v)
    return v


def changelog():
    path = os.path.join(ROOT, 'CHANGELOG.md')
    if not os.path.exists(path):
        fail('CHANGELOG.md is missing')
    with open(path, encoding='utf-8') as f:
        text = f.read()
    heads = list(re.finditer(r'^## +v?(\d+(?:\.\d+)*)\b.*$', text, re.M))
    if not heads:
        fail('CHANGELOG.md has no "## <version>" section')
    entries = []
    for i, m in enumerate(heads):
        end = heads[i + 1].start() if i + 1 < len(heads) else len(text)
        entries.append((m.group(1), text[m.end():end].strip(), m.group(0)))
    versions = [vtuple(e[0]) for e in entries]
    if versions != sorted(versions, reverse=True) or len(set(versions)) != len(versions):
        fail('CHANGELOG.md sections must be newest first, each version once')
    return entries


def check():
    v = manifest_version()
    entries = changelog()
    newest = entries[0][0]
    if vtuple(newest) > vtuple(v):
        fail('CHANGELOG.md already describes %s but manifest.json still says %s: bump the manifest' % (newest, v))
    # Chrome injects a file named in two content_scripts entries only once, in the first one, so a file listed for both
    # the isolated and the MAIN world silently misses the second (0.6.0.3: names.js, «ادغام صوت‌ها» failed).
    with open(os.path.join(ROOT, SRC, 'manifest.json'), encoding='utf-8') as f:
        seen = {}
        for i, cs in enumerate(json.load(f).get('content_scripts', [])):
            for p in cs.get('js', []) + cs.get('css', []):
                if p in seen and seen[p] != i:
                    fail('manifest.json lists %s in two content_scripts entries; Chrome loads it only in the first' % p)
                seen[p] = i
    return v, entries


def git(*args):
    return subprocess.run(['git', '-C', ROOT] + list(args), capture_output=True, text=True, encoding='utf-8').stdout.strip()


def manifest_files(m):
    """Every file the manifest points at, relative to the extension folder."""
    out = []
    for cs in m.get('content_scripts', []):
        out += cs.get('js', []) + cs.get('css', [])
    bg = m.get('background', {}).get('service_worker')
    if bg:
        out.append(bg)
    act = m.get('action', {})
    if act.get('default_popup'):
        out.append(act['default_popup'])
    icons = act.get('default_icon', {})
    out += list(icons.values()) if isinstance(icons, dict) else [icons]
    out += list(m.get('icons', {}).values())
    for w in m.get('web_accessible_resources', []):
        out += w.get('resources', [])
    return out


def build(v):
    src = os.path.join(ROOT, SRC)
    dist = os.path.join(ROOT, 'dist')
    os.makedirs(dist, exist_ok=True)
    out = os.path.join(dist, NAME + '.zip')
    names = []
    with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
        for inc in INCLUDE:
            base = os.path.normpath(os.path.join(src, inc))
            paths = [base] if os.path.isfile(base) else [
                os.path.join(d, fn) for d, dirs, files in os.walk(base)
                if not any(part.startswith('.') for part in os.path.relpath(d, src).split(os.sep) if part != '.')
                for fn in sorted(files) if not fn.startswith('.')]
            for path in paths:
                rel = os.path.relpath(path, src).replace(os.sep, '/')
                z.write(path, NAME + '/' + rel)
                names.append(rel)
        for e in EXTRA:
            z.write(os.path.join(ROOT, e), NAME + '/' + e)
    # verify: every file the manifest needs is in the ZIP, and the ZIP's manifest has this version
    with zipfile.ZipFile(out) as z:
        listed = set(z.namelist())
        m = json.loads(z.read(NAME + '/manifest.json').decode('utf-8'))
    if m.get('version') != v:
        fail('the ZIP\'s manifest says %s, expected %s' % (m.get('version'), v))
    need = manifest_files(m)
    with zipfile.ZipFile(out) as z:  # pages inside the ZIP (popup, frames) name their own scripts and styles
        for n in listed:
            if n.endswith('.html'):
                page = z.read(n).decode('utf-8', 'replace')
                here = os.path.dirname(n[len(NAME) + 1:])
                for ref in re.findall(r'(?:src|href)="([^":#?]+)"', page):
                    need.append(os.path.normpath(os.path.join(here, ref)).replace(os.sep, '/'))
    missing = sorted(set(f for f in need if NAME + '/' + f not in listed))
    if missing:
        fail('the ZIP lacks files the manifest needs: ' + ', '.join(missing))
    size = os.path.getsize(out)
    print('built %s (%d files, %.0f KB), version %s' % (os.path.relpath(out, ROOT), len(listed), size / 1024, v))
    return out


def publish(v, notes, zip_path, head):
    tag = 'v' + v
    if len(v.split('.')) > 3:
        fail('%s is a test version (fourth number); set manifest.json to the three-part release version first' % v)
    if 'منتشر نشده' in head:
        fail('the CHANGELOG.md section for %s still says it is unreleased: put the release date in its heading' % v)
    if git('status', '--porcelain'):
        fail('the working tree has uncommitted changes: commit them first')
    git('fetch', '-q', 'origin')
    if git('rev-parse', 'HEAD') != git('rev-parse', 'origin/main'):
        fail('HEAD is not the same as origin/main: push first')
    r = subprocess.run(['gh', 'release', 'view', '--repo', REPO, '--json', 'tagName', '--jq', '.tagName'],
                       capture_output=True, text=True)
    latest = r.stdout.strip().lstrip('v') if r.returncode == 0 else ''
    if latest and vtuple(latest) and vtuple(latest) >= vtuple(v):
        fail('GitHub already has release %s; bump the version in manifest.json and CHANGELOG.md' % latest)
    page = 'https://%s.github.io/%s/' % tuple(REPO.split('/'))
    body = notes + '\n\n---\nراهنمای نصب و به‌روزرسانی: ' + page
    r = subprocess.run(['gh', 'release', 'create', tag, zip_path, '--repo', REPO, '--target', 'main',
                        '--title', '%s %s' % (NAME, v), '--notes', body])
    if r.returncode:
        fail('gh release create failed')
    print('published %s: https://github.com/%s/releases/tag/%s' % (tag, REPO, tag))


def main():
    mode = sys.argv[1] if len(sys.argv) > 1 else ''
    v, entries = check()
    if mode == '--check':
        print('release check ok: version %s' % v)
        return
    test_of = '.'.join(v.split('.')[:3]) if len(v.split('.')) > 3 else None  # a test build belongs to its release's section
    if mode == '--build' and test_of and entries[0][0] == test_of:
        build(v)
        return
    if entries[0][0] != v:
        fail('CHANGELOG.md has no section for %s (newest is %s): write the release notes first' % (v, entries[0][0]))
    zip_path = build(v)
    if mode == '--build':
        return
    publish(v, entries[0][1], zip_path, entries[0][2])


if __name__ == '__main__':
    main()
