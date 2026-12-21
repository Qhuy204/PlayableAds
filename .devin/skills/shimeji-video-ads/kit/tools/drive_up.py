import json, sys, os, urllib.request, urllib.parse, glob
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
import envload
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))  # always run relative to kit/
env = envload.load()
# usage: drive_up.py [--root NAME] [--people A:10,B:rest] [--glob 'dist/mooshi-ad-*.mp4']
def arg(n, d):
    return sys.argv[sys.argv.index(n) + 1] if n in sys.argv else d
ROOT_NAME = arg('--root', 'Shimeji videos')
PEOPLE = [p.split(':') for p in arg('--people', 'A:10,B:rest').split(',')]
def req(url, data=None, headers=None, method=None):
    r = urllib.request.Request(url, data=data, headers=headers or {}, method=method)
    try:
        with urllib.request.urlopen(r, timeout=300) as x: return x.status, x.read(), x.headers
    except urllib.error.HTTPError as e: return e.code, e.read(), e.headers
st, b, _ = req('https://oauth2.googleapis.com/token', urllib.parse.urlencode({'client_id': env['GOOGLE_DRIVE_CLIENT_ID'], 'client_secret': env['GOOGLE_DRIVE_CLIENT_SECRET'], 'refresh_token': env['GOOGLE_DRIVE_REFRESH_TOKEN'], 'grant_type': 'refresh_token'}).encode(), {'Content-Type': 'application/x-www-form-urlencoded'})
tok = json.loads(b)
if 'access_token' not in tok: print('TOKEN FAIL', st, tok.get('error'), tok.get('error_description')); sys.exit(1)
AH = {'Authorization': 'Bearer ' + tok['access_token']}; print('scope:', tok.get('scope'))
def find(name, parent=None):
    q = f"name='{name}' and mimeType='application/vnd.google-apps.folder' and trashed=false" + (f" and '{parent}' in parents" if parent else '')
    st, b, _ = req('https://www.googleapis.com/drive/v3/files?' + urllib.parse.urlencode({'q': q, 'fields': 'files(id,name,parents)', 'supportsAllDrives': 'true', 'includeItemsFromAllDrives': 'true', 'corpora': 'allDrives'}), headers=AH)
    return json.loads(b).get('files', []) if st == 200 else (print('find err', st, b[:200]) or [])
PARENT = env.get('DRIVE_PARENT_ID') or sys.exit('set DRIVE_PARENT_ID (folder id that will contain the root folder)')
def mk(name, parent):
    ex = find(name, parent)
    if ex: return ex[0]['id']
    st, b, _ = req('https://www.googleapis.com/drive/v3/files?supportsAllDrives=true&fields=id', json.dumps({'name': name, 'mimeType': 'application/vnd.google-apps.folder', 'parents': [parent]}).encode(), {**AH, 'Content-Type': 'application/json'}, 'POST')
    if st != 200: print('MKDIR FAIL', name, st, b[:200]); sys.exit(2)
    return json.loads(b)['id']
rid = mk(ROOT_NAME, PARENT)
files = sorted(glob.glob(arg('--glob', 'dist/mooshi-ad-*.mp4')))
groups, i = [], 0
for name, n in PEOPLE:
    k = len(files) - i if n == 'rest' else int(n); groups.append((name, files[i:i + k])); i += k
subs = {g: mk(g, rid) for g, _ in groups}
ok = 0
for grp, fl in groups:
    for f in fl:
        name = os.path.basename(f)
        st, b, h = req('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true', json.dumps({'name': name, 'parents': [subs[grp]]}).encode(), {**AH, 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': 'video/mp4'}, 'POST')
        if st != 200: print('INIT FAIL', name, st, b[:200]); continue
        st, b, _ = req(h['Location'], open(f, 'rb').read(), {'Content-Type': 'video/mp4'}, 'PUT'); print(grp, name, st, flush=True); ok += st in (200, 201)
print('uploaded', ok, '/', len(files))
