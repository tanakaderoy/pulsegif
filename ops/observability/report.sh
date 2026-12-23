#!/usr/bin/env bash
# PulseGIF usage & health report from Cloud Logging — free tier, read-only.
#
# Needs only roles/logging.viewer (no Log Analytics, metrics, or dashboards).
# Summarizes the app's own structured logs (src/logger.js): analytics events
# (type="analytics") and request logs (type="request").
#
# Usage: ops/observability/report.sh [days]        (default 7, max 30 = log retention)
# Env:   PROJECT_ID (default: gcloud config), SERVICE_NAME (default: x-gif-saver),
#        MAX_ENTRIES (default: 50000)
set -euo pipefail

DAYS="${1:-7}"
if ! [[ "$DAYS" =~ ^[0-9]+$ ]] || (( DAYS < 1 || DAYS > 30 )); then
  echo "Usage: $0 [days 1-30]" >&2
  exit 2
fi
PROJECT_ID="${PROJECT_ID:-$(gcloud config get-value project --quiet 2>/dev/null)}"
SERVICE_NAME="${SERVICE_NAME:-x-gif-saver}"
MAX_ENTRIES="${MAX_ENTRIES:-50000}"
if [[ -z "$PROJECT_ID" ]]; then
  echo "Set PROJECT_ID or run: gcloud config set project <id>" >&2
  exit 2
fi
for bin in gcloud jq; do
  command -v "$bin" >/dev/null || { echo "Missing required tool: $bin" >&2; exit 2; }
done

TMP="$(mktemp "${TMPDIR:-/tmp}/pulsegif-report.XXXXXX")"
trap 'rm -f "$TMP"' EXIT

echo "Fetching ${DAYS}d of logs for ${SERVICE_NAME} in ${PROJECT_ID}..." >&2
gcloud logging read \
  "resource.type=\"cloud_run_revision\" AND resource.labels.service_name=\"${SERVICE_NAME}\" AND ((NOT log_id(\"run.googleapis.com/requests\") AND (jsonPayload.type=\"analytics\" OR jsonPayload.type=\"request\" OR severity>=WARNING)) OR (log_id(\"run.googleapis.com/requests\") AND httpRequest.status>=500))" \
  --project="$PROJECT_ID" \
  --freshness="${DAYS}d" \
  --limit="$MAX_ENTRIES" \
  --order=asc \
  --format=json >"$TMP"

jq -r --arg days "$DAYS" --argjson max "$MAX_ENTRIES" '
  def pct(p): if length == 0 then "-" else sort | .[((length - 1) * p | floor)] | tostring end;
  def rate(ok; total): if total == 0 then "-" else "\((ok * 100 / total) | floor)%" end;
  def pad(n): tostring | if length >= n then . else . + (" " * (n - length)) end;
  def lpad(n): tostring | if length >= n then . else (" " * (n - length)) + . end;
  def kb: if . == null then "-" else "\((. / 1024) | floor) KB" end;
  def counts: group_by(.) | map({k: (.[0] // "unknown" | tostring), n: length}) | sort_by(-.n);
  def show_counts(indent): if length == 0 then "\(indent)(none)" else map("\(indent)\(.k | pad(26)) \(.n)") | join("\n") end;

  (map(select(.jsonPayload.type == "analytics") | .jsonPayload + {day: .timestamp[0:10]})) as $ev
  | (map(select(.jsonPayload.type == "request") | .jsonPayload)) as $rq
  | (map(select(.httpRequest.status? and (.logName | endswith("requests"))) | .httpRequest.status)) as $plat5xx
  | (map(select(.httpRequest == null and (.severity == "WARNING" or .severity == "ERROR" or .severity == "CRITICAL")
                and (.jsonPayload.type // "") != "request")
         | "\(.severity): \(.jsonPayload.message // .textPayload // "(no message)" | tostring | .[0:70])")) as $warn
  | ($ev | map(select(.event == "convert"))) as $cv
  | ($ev | map(select(.event == "resolve"))) as $rs
  | ($ev | map(select(.event == "download_mp4"))) as $dl

  | "PulseGIF report — last \($days) day(s), \(length) log entries"
  , (if length >= $max then "WARNING: hit MAX_ENTRIES=\($max); older entries were cut off. Raise MAX_ENTRIES." else empty end)
  , ""
  , "== Daily usage (people only; bots excluded) =="
  , "\("day" | pad(11)) \("visitors" | lpad(8)) \("views" | lpad(6)) \("resolve" | lpad(8)) \("convert" | lpad(8)) \("mp4" | lpad(5)) \("apk" | lpad(4))"
  , ($ev | group_by(.day) | .[]
      | . as $d
      | "\($d[0].day | pad(11)) \([$d[].visitor | select(.)] | unique | length | lpad(8)) \($d | map(select(.event == "page_view")) | length | lpad(6)) \("\($d | map(select(.event == "resolve" and .ok == true)) | length)/\($d | map(select(.event == "resolve")) | length)" | lpad(8)) \("\($d | map(select(.event == "convert" and .ok == true)) | length)/\($d | map(select(.event == "convert")) | length)" | lpad(8)) \($d | map(select(.event == "download_mp4" and .ok == true)) | length | lpad(5)) \($d | map(select(.event == "apk_download")) | length | lpad(4))")
  , (if ($ev | length) == 0 then "(no analytics events)" else empty end)
  , "  resolve/convert columns are ok/total. Visitor IDs rotate daily (and on server restart while"
  , "  VISITOR_HASH_SECRET is unset), so visitors are per-day estimates and are not summed."
  , ""
  , "== Funnel (visitor-days) =="
  , ($ev | map(select(.visitor)) | group_by(.day) | map(
        . as $d
        | {pv: ($d | map(select(.event == "page_view") | .visitor) | unique),
           rs: ($d | map(select(.event == "resolve" and .ok == true) | .visitor) | unique),
           cv: ($d | map(select(.event == "convert" and .ok == true) | .visitor) | unique)})
      | {pv: (map(.pv | length) | add // 0), rs: (map(.rs | length) | add // 0), cv: (map(.cv | length) | add // 0)}
      | "  viewed page      \(.pv)\n  resolved a link  \(.rs)  (\(rate(.rs; .pv)))\n  converted a GIF  \(.cv)  (\(rate(.cv; .pv)))")
  , ""
  , "== Conversions =="
  , "  total \($cv | length), ok \($cv | map(select(.ok == true)) | length), success \(rate($cv | map(select(.ok == true)) | length; $cv | length))"
  , "  duration p50 \($cv | map(select(.ok == true) | .durationMs // empty) | pct(0.5)) ms, p95 \($cv | map(select(.ok == true) | .durationMs // empty) | pct(0.95)) ms"
  , "  GIF size   p50 \($cv | map(select(.ok == true) | .bytes // empty) | (pct(0.5) | tonumber? // null) | kb), max \($cv | map(select(.ok == true) | .bytes // empty) | max | kb)"
  , "  by quality:"
  , ($cv | map(.quality) | counts | show_counts("    "))
  , ""
  , "== Errors shown to people =="
  , ($rs + $cv + $dl | map(select(.ok == false) | "\(.event): \(.errorCode // "unknown")") | counts | show_counts("  "))
  , "  rate limited:"
  , ($ev | map(select(.event == "rate_limited") | "\(.route // "?") \(.code // "")") | counts | show_counts("    "))
  , ""
  , "== Requests =="
  , "  total \($rq | length) (bots \($rq | map(select(.bot == true)) | length)), 4xx \($rq | map(select(.status >= 400 and .status < 500)) | length), 5xx \($rq | map(select(.status >= 500)) | length)"
  , "  \("route" | pad(16)) \("count" | lpad(6)) \("p50 ms" | lpad(7)) \("p95 ms" | lpad(7)) \("5xx" | lpad(4))"
  , ($rq | group_by(.route) | sort_by(-length) | .[]
      | "  \(.[0].route // "?" | pad(16)) \(length | lpad(6)) \(map(.latencyMs) | pct(0.5) | lpad(7)) \(map(.latencyMs) | pct(0.95) | lpad(7)) \(map(select(.status >= 500)) | length | lpad(4))")
  , "  by status:"
  , ($rq | map(.status) | counts | show_counts("    "))
  , ""
  , "== Platform =="
  , "  Cloud Run 5xx responses (includes crashes/timeouts the app could not log): \($plat5xx | length)"
  , ""
  , "== Server warnings & errors (excluding request logs) =="
  , ($warn | counts | show_counts("  "))
' "$TMP"
