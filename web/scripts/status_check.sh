#!/bin/sh
base="${LINKMAP_URL:-https://trylinkmap.vercel.app}"
echo "HTTP status codes from $base, $(date -u +%Y-%m-%d)"
for path in / /screen /screen/02873779 /screen/00238937 /how-it-works /results /sitemap.xml /robots.txt /llms.txt /nonexistent /screen/nonexistent; do
  printf '%s %s\n' "$(curl -s -o /dev/null -w '%{http_code}' "$base$path")" "$path"
done
