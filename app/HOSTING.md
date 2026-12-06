# Hosting

Production is https://tiat.egge.us/, served by one Cloudflare Worker (`tiat-archive`). The config is
`wrangler.jsonc` at the repo root and the Worker source is `worker/index.js`.

| Path | Served from | Notes |
|---|---|---|
| `/`, `/css/*`, `/js/*` | Workers static assets (the `app/` folder) | `app/.assetsignore` keeps `data/`, `tiles/` and the docs out |
| `/tiles/*` | R2 bucket `tiat-archive` | byte ranges (`206`, `Content-Range`), `ETag`, `HEAD`, `If-None-Match` |
| `/data/*` | R2 bucket `tiat-archive` | `.csv.gz` as `application/gzip` with no `Content-Encoding` (the app gunzips it) |

Everything is same-origin, so `tilesBase` and `dataBase` in `js/config.js` stay relative and no CORS
setup is needed. Workers static assets cap files at 25 MiB, which is why the 98 MB `tracts.pmtiles`
and the profile files live in R2.

## Deploy

From the repo root, with wrangler 4 logged in to the account that owns the bucket:

```
npx wrangler@4 r2 bucket create tiat-archive          # first time only
cd app
npx wrangler@4 r2 object put tiat-archive/tiles/tracts.pmtiles --file tiles/tracts.pmtiles --content-type application/octet-stream --remote
npx wrangler@4 r2 object put tiat-archive/tiles/states.pmtiles --file tiles/states.pmtiles --content-type application/octet-stream --remote
for f in data/meta.json data/manifest.json; do npx wrangler@4 r2 object put "tiat-archive/$f" --file "$f" --content-type application/json --remote; done
for f in data/tracts.csv.gz data/profiles/*.csv.gz; do npx wrangler@4 r2 object put "tiat-archive/$f" --file "$f" --content-type application/gzip --remote; done
cd ..
npx wrangler@4 deploy
```

Re-upload `data/meta.json` and `data/manifest.json` whenever they change; the Worker serves them from
R2, not from the static assets.

## Turning on the DataLumos links

`dataLumosUrl` and `downloads[].href` in `js/config.js` are empty until the deposit is published. While
empty, the banner reads "DataLumos archive record: forthcoming" and the download dialog lists no links.
Fill in the URLs and run `npx wrangler@4 deploy`.

## Notes

- Place search uses the public Nominatim instance, at most 1 request per second, on Enter only. If
  traffic grows, set `geocoder` to `null` or use a keyed provider.
- Check after a deploy: `curl -sI -r 0-1023 https://tiat.egge.us/tiles/tracts.pmtiles` returns `206`.
