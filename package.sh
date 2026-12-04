#!/bin/sh
# Builds the Plesk deploy package: static site + PHP API + legal texts.
set -e
cd "$(dirname "$0")"
(cd app && bun run build)
rm -rf pkg && mkdir pkg
cp -r app/dist/client/. pkg/
rm -f pkg/assets/world/*.mp4   # videos are served from Cloudflare Pages
cp php/.htaccess php/.user.ini pkg/
cp -r php/api pkg/api
cp app/src/site/legal.json pkg/api/_legal.json
rm -f eshki-site.zip && (cd pkg && zip -qr -X ../eshki-site.zip .)
sha256sum eshki-site.zip
