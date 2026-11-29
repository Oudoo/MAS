#!/usr/bin/env bash
# AT-13 — data survives an application restart.
#
# Requires a production build (npm run build) and a seeded database (npm run setup).
# Starts the app, submits one synthetic booking request ("Restart Check") through the
# public API, stops the server, starts it again and reads the request back through
# its confirmation page. Leaves that one pending request in the configured database.
set -euo pipefail

PORT="${PORT:-3300}"
BASE="http://localhost:${PORT}"
LOG="${TMPDIR:-/tmp}/mas-verify-restart.log"
PID=""

start_server() {
  npx next start -p "$PORT" >>"$LOG" 2>&1 &
  PID=$!
  for _ in $(seq 1 60); do
    if curl -fs -o /dev/null "$BASE/"; then return 0; fi
    sleep 1
  done
  echo "Server did not start (see $LOG)"; exit 1
}

stop_server() {
  kill "$PID" 2>/dev/null || true
  wait "$PID" 2>/dev/null || true
}
trap stop_server EXIT

DATE=$(node -e 'const d=new Date(Date.now()+20*864e5);console.log(new Intl.DateTimeFormat("en-CA",{timeZone:"Africa/Cairo"}).format(d))')

echo "1/4 Starting the app on :$PORT"
start_server
START=$(curl -fs "$BASE/api/public/availability?serviceId=demo-svc-soiree&date=$DATE&location=STUDIO" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const j=JSON.parse(s);if(!j.slots.length){process.exit(3)}console.log(j.slots[0].start)})')

echo "2/4 Submitting a booking request for $DATE ($START)"
RESPONSE=$(curl -fs -X POST "$BASE/api/public/booking-requests" -H 'content-type: application/json' \
  -d "{\"serviceId\":\"demo-svc-soiree\",\"dateKey\":\"$DATE\",\"start\":\"$START\",\"locationType\":\"STUDIO\",\"partySize\":1,\"name\":\"Restart Check\",\"phone\":\"01005550999\",\"language\":\"en\"}")
REF=$(echo "$RESPONSE" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s).reference))')
TOKEN=$(echo "$RESPONSE" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s).token))')
echo "    created $REF"

echo "3/4 Restarting the app"
stop_server
start_server

echo "4/4 Reading the request back after the restart"
PAGE=$(curl -fs "$BASE/booking/confirmation?ref=$REF&t=$TOKEN")
if echo "$PAGE" | grep -q "$REF" && echo "$PAGE" | grep -q "Request received"; then
  echo "PASS — $REF persisted across the restart."
else
  echo "FAIL — $REF not found after restart."; exit 1
fi
