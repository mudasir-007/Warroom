#!/bin/sh
set -eu

export PORT="${PORT:-16686}"
envsubst '${PORT}' < /etc/nginx/templates/default.conf.template > /etc/nginx/conf.d/default.conf

JAEGER_BIN=""
for candidate in /usr/local/bin/all-in-one*; do
  if [ -x "$candidate" ]; then
    JAEGER_BIN="$candidate"
    break
  fi
done

if [ -z "$JAEGER_BIN" ]; then
  echo "Jaeger binary not found in /usr/local/bin" >&2
  exit 1
fi

"$JAEGER_BIN" --collector.otlp.enabled=true &
exec nginx -g 'daemon off;'
