#!/bin/sh
set -e

if [ ! -f /tmp/airesearchops.db ] && [ -f /app/seed/airesearchops.db ]; then
  cp /app/seed/airesearchops.db /tmp/airesearchops.db
fi

export AIRESEARCH_DATABASE_URL="sqlite:////tmp/airesearchops.db"
export AIRESEARCH_TRUST_PROXY_HEADERS="true"
export AIRESEARCH_CORS_ORIGIN_REGEX="^https://.*\\.vercel\\.app$"
export PYTHONPATH="/app/backend"

uvicorn app.main:app --app-dir /app/backend --host 127.0.0.1 --port 8000 --log-level warning &

for i in $(seq 1 40); do
  if python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/health', timeout=1)" >/dev/null 2>&1; then
    break
  fi
  sleep 0.25
done

export HOSTNAME="0.0.0.0"
export PORT="${PORT:-80}"
exec node /app/frontend/server.js
