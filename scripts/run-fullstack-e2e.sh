#!/usr/bin/env bash
set -euo pipefail

FRONTEND_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BACKEND_DIR="${TAMP_BACKEND_DIR:-$(cd "$FRONTEND_DIR/../.." && pwd)/tamp_backend}"
TEST_URL="${TEST_DATABASE_URL:-}"

if [[ -z "$TEST_URL" || "${TEST_URL##*/}" != *test* ]]; then
  echo "Set TEST_DATABASE_URL to a dedicated PostgreSQL database whose name contains 'test'." >&2
  exit 2
fi
if [[ ! -x "$BACKEND_DIR/.venv/bin/python" ]]; then
  echo "Backend virtual environment not found at $BACKEND_DIR/.venv" >&2
  exit 2
fi

E2E_BACKEND_PORT="${TAMP_E2E_BACKEND_PORT:-5517}"
export TAMP_E2E_BACKEND_PORT="$E2E_BACKEND_PORT"
[[ "$E2E_BACKEND_PORT" =~ ^[0-9]+$ ]] || { echo "Invalid test backend port" >&2; exit 2; }
"$BACKEND_DIR/.venv/bin/python" - "$E2E_BACKEND_PORT" <<'PYPORT'
import socket, sys
with socket.socket() as listener:
    listener.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    try:
        listener.bind(("127.0.0.1", int(sys.argv[1])))
    except OSError:
        raise SystemExit("Test backend port is occupied. Choose TAMP_E2E_BACKEND_PORT; refusing to reuse another service.")
PYPORT

BACKEND_PID=""
ROUTING_PID=""
cleanup() {
  if [[ -n "$ROUTING_PID" ]]; then kill "$ROUTING_PID" 2>/dev/null || true; wait "$ROUTING_PID" 2>/dev/null || true; fi
  if [[ -n "$BACKEND_PID" ]]; then kill "$BACKEND_PID" 2>/dev/null || true; wait "$BACKEND_PID" 2>/dev/null || true; fi
}
trap cleanup EXIT INT TERM

cd "$BACKEND_DIR"
export DATABASE_URL="$TEST_URL"
export ENVIRONMENT=development
export DEV_EMAIL_CODES=true
export SECRET_KEY="fullstack-e2e-secret-key-change-only-in-tests"
export CORS_ORIGINS='["http://127.0.0.1:4174"]'
export ALLOWED_HOSTS='["127.0.0.1","localhost"]'
export BOOTSTRAP_SECRET=""
export RETURN_LOAD_ROAD_ROUTING_ENABLED=false
export GEOCODING_PROVIDER=local
export ROUTING_PROVIDER=estimated
export MAILJET_API_KEY=""
export MAILJET_SECRET_KEY=""
export SMTP_HOST=""
export UPLOAD_PATH=/tmp/tamp-e2e-uploads
export LOG_PATH="/tmp/tamp-e2e-logs"
"$BACKEND_DIR/.venv/bin/python" -m alembic upgrade head
if [[ "${TAMP_E2E_SUITE:-}" == "contracts" ]]; then
  PYTHONPATH="$BACKEND_DIR" "$BACKEND_DIR/.venv/bin/python" "$FRONTEND_DIR/scripts/seed-contract-e2e.py"
elif [[ "${TAMP_E2E_SUITE:-}" == "return-loads" ]]; then
  PYTHONPATH="$BACKEND_DIR" "$BACKEND_DIR/.venv/bin/python" "$FRONTEND_DIR/scripts/seed-return-load-e2e.py"
elif [[ "${TAMP_E2E_SUITE:-}" == "shared-loads" ]]; then
  export ROUTING_PROVIDER=valhalla
  export TAMP_E2E_ROUTING_PORT="${TAMP_E2E_ROUTING_PORT:-5518}"
  export VALHALLA_URL="http://127.0.0.1:$TAMP_E2E_ROUTING_PORT"
  PYTHONPATH="$BACKEND_DIR" "$BACKEND_DIR/.venv/bin/python" "$FRONTEND_DIR/scripts/seed-shared-load-e2e.py"
  "$BACKEND_DIR/.venv/bin/python" "$FRONTEND_DIR/scripts/shared-routing-fixture.py" > /tmp/tamp-e2e-routing.log 2>&1 &
  ROUTING_PID=$!
  sleep 0.5
  kill -0 "$ROUTING_PID" 2>/dev/null || { cat /tmp/tamp-e2e-routing.log; exit 1; }
else
  "$BACKEND_DIR/.venv/bin/python" -m scripts.seed_e2e
fi
"$BACKEND_DIR/.venv/bin/python" -m uvicorn app.main:app --host 127.0.0.1 --port "$E2E_BACKEND_PORT" --no-proxy-headers > /tmp/tamp-e2e-backend.log 2>&1 &
BACKEND_PID=$!

for _ in {1..40}; do
  kill -0 "$BACKEND_PID" 2>/dev/null || { cat /tmp/tamp-e2e-backend.log; exit 1; }
  if curl --fail --silent http://127.0.0.1:${E2E_BACKEND_PORT}/api/v1/health >/dev/null; then break; fi
  sleep 0.25
done
curl --fail --silent http://127.0.0.1:${E2E_BACKEND_PORT}/api/v1/health >/dev/null || { cat /tmp/tamp-e2e-backend.log; exit 1; }

cd "$FRONTEND_DIR"
npm run build
PLAYWRIGHT_DEMO="${PLAYWRIGHT_DEMO:-0}" npx playwright test --config playwright.fullstack.config.ts "$@"
