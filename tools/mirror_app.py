"""Mirror the public TIAT ExB app's static files from high-street.bitbucket.io/cost-burden/.
Seeds: URLs observed in a live browser load + widget manifests from config.json.
Crawls string references in fetched JS/JSON/CSS/HTML, restricted to the app prefix.
Logs every fetch to raw/CAPTURE.md and raw/app_mirror/MIRROR_LOG.tsv."""
import sys, re, os, json, time, urllib.request, urllib.parse
ROOT = "https://high-street.bitbucket.io/cost-burden/"
BASE = ROOT + "cdn/57/"
OUT = "raw/app_mirror"
seeds = [l.strip() for l in open(sys.argv[1]) if l.strip()]
cfg = json.load(open(OUT + "/cdn/57/config.json"))
for w in sorted({v["uri"] for v in cfg.get("widgets", {}).values()}):
    for f in ["manifest.json", "config.json", "icon.svg", "dist/runtime/widget.js",
              "dist/runtime/translations/default.js", "style.css"]:
        seeds.append(BASE + w + f)
seeds += [ROOT, ROOT + "assets/exb.ico", BASE + "config.json", ROOT + "manifest.json",
          ROOT + "service-worker.js", BASE + "service-worker.js", BASE + "index.html"]
seen, queue = set(), list(dict.fromkeys(seeds))
ref_re = re.compile(r'["\'`(]((?:\.{0,2}/)?[A-Za-z0-9_\-./${}]+\.(?:js|json|css|svg|png|jpg|jpeg|gif|ico|woff2?|ttf|html|geojson|csv|pbf|pmtiles|txt|md))["\'`)]')
logf = open(OUT + "/MIRROR_LOG.tsv", "a"); cap = open("raw/CAPTURE.md", "a")
def local_path(u):
    p = urllib.parse.urlparse(u).path[len("/cost-burden/"):]
    if p == "" or p.endswith("/"): p += "index.html"
    return os.path.join(OUT, p)
while queue:
    u = queue.pop(0).split("?")[0].split("#")[0]
    u = urllib.parse.urljoin(u, ".") + os.path.basename(urllib.parse.urlparse(u).path) if False else u
    u = re.sub(r'(?<!:)//+', '/', u.replace("https://", "https:@@")).replace("https:@@", "https://")
    if u in seen or not u.startswith(ROOT) or "${" in u: continue
    seen.add(u)
    try:
        req = urllib.request.Request(u, headers={"User-Agent": "Mozilla/5.0 (data-rescue archival client)"})
        with urllib.request.urlopen(req, timeout=60) as r: data, code = r.read(), r.status
    except urllib.error.HTTPError as e: data, code = None, e.code
    except Exception as e: data, code = None, str(e)[:40]
    ts = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    lp = local_path(u) if data is not None else ""
    logf.write(f"{ts}\t{code}\t{u}\t{lp}\n")
    if data is None: continue
    if not (u == ROOT or u == BASE + "config.json"):
        os.makedirs(os.path.dirname(lp), exist_ok=True); open(lp, "wb").write(data)
    cap.write(f"| {ts} | {u} | {code} | {lp} |\n")
    if re.search(r'\.(js|json|css|html)$', lp) or lp.endswith("index.html"):
        txt = data.decode("utf-8", "replace")
        for m in ref_re.findall(txt):
            for b in {u, BASE}:
                queue.append(urllib.parse.urljoin(b, m))
print(len(seen), "urls tried")
