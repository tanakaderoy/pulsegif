#!/usr/bin/env bash
set -euo pipefail

PROJECT_ID="${PROJECT_ID:-$(gcloud config get-value project --quiet)}"
REGION="${REGION:-us-west2}"
SERVICE_NAME="${SERVICE_NAME:-x-gif-saver}"
DOMAIN="${DOMAIN:-pulsegif.cloud.run}"
SECRET_NAME="${SECRET_NAME:-visitor-hash-secret}"
ALERT_EMAIL="${ALERT_EMAIL:-}"
BUDGET_AMOUNT="${BUDGET_AMOUNT:-5USD}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if [[ -z "$PROJECT_ID" ]]; then
  echo "PROJECT_ID is required" >&2
  exit 1
fi

echo "==> Project: $PROJECT_ID | Service: $SERVICE_NAME ($REGION)"

# 1. Enable required APIs (idempotent)
for api in logging.googleapis.com monitoring.googleapis.com secretmanager.googleapis.com; do
  if gcloud services list --enabled --project="$PROJECT_ID" --format="value(config.name)" --quiet | grep -qx "$api"; then
    echo "API already enabled: $api"
  else
    echo "Enabling API: $api"
    gcloud services enable "$api" --project="$PROJECT_ID" --quiet
  fi
done

# 2. Visitor hash secret + Cloud Run runtime SA binding
PROJECT_NUMBER="$(gcloud projects describe "$PROJECT_ID" --format="value(projectNumber)" --quiet)"
RUNTIME_SA="$(gcloud run services describe "$SERVICE_NAME" --region="$REGION" --project="$PROJECT_ID" --format="value(spec.template.spec.serviceAccountName)" --quiet)"
if [[ -z "$RUNTIME_SA" ]]; then
  RUNTIME_SA="${PROJECT_NUMBER}-compute@developer.gserviceaccount.com"
fi

if ! gcloud secrets describe "$SECRET_NAME" --project="$PROJECT_ID" --quiet >/dev/null 2>&1; then
  echo "Creating secret: $SECRET_NAME"
  openssl rand -hex 32 | tr -d '\n' | gcloud secrets create "$SECRET_NAME" --data-file=- --project="$PROJECT_ID" --quiet
else
  echo "Secret already exists: $SECRET_NAME"
fi

gcloud secrets add-iam-policy-binding "$SECRET_NAME" \
  --member="serviceAccount:${RUNTIME_SA}" \
  --role="roles/secretmanager.secretAccessor" \
  --project="$PROJECT_ID" \
  --quiet >/dev/null

gcloud run services update "$SERVICE_NAME" \
  --region="$REGION" \
  --project="$PROJECT_ID" \
  --update-secrets="VISITOR_HASH_SECRET=${SECRET_NAME}:latest" \
  --update-env-vars="GOOGLE_CLOUD_PROJECT=${PROJECT_ID}" \
  --quiet

# 3. Log-based metrics (low-cardinality labels only)
ensure_counter_metric() {
  local name="$1"
  local desc="$2"
  local filter="$3"
  local cfg
  cfg="$(mktemp)"
  printf '%s\n' "$desc" > "$cfg"
  if gcloud logging metrics describe "$name" --project="$PROJECT_ID" --quiet >/dev/null 2>&1; then
    echo "Metric exists: $name"
  else
    echo "Creating counter metric: $name"
    gcloud logging metrics create "$name" \
      --project="$PROJECT_ID" \
      --description="$desc" \
      --log-filter="$filter" \
      --quiet
  fi
  rm -f "$cfg"
}

ensure_yaml_metric() {
  local name="$1"
  local yaml_content="$2"
  local tmp
  tmp="$(mktemp --suffix=.yaml)"
  printf '%s\n' "$yaml_content" > "$tmp"
  if gcloud logging metrics describe "$name" --project="$PROJECT_ID" --quiet >/dev/null 2>&1; then
    echo "Metric exists: $name"
  else
    echo "Creating metric from config: $name"
    gcloud logging metrics create "$name" --project="$PROJECT_ID" --config-from-file="$tmp" --quiet
  fi
  rm -f "$tmp"
}

BASE_FILTER="resource.type=\"cloud_run_revision\" AND resource.labels.service_name=\"${SERVICE_NAME}\" AND jsonPayload.type=\"analytics\""

ensure_counter_metric "pulsegif/page_views" \
  "PulseGIF page views (non-bot)" \
  "${BASE_FILTER} AND jsonPayload.event=\"page_view\""

ensure_yaml_metric "pulsegif/conversions" "
description: PulseGIF GIF conversions by outcome (non-bot)
filter: '${BASE_FILTER} AND jsonPayload.event=\"convert\"'
metricDescriptor:
  metricKind: DELTA
  valueType: INT64
  labels:
    - key: ok
      valueType: STRING
      description: Whether conversion completed successfully
labelExtractors:
  ok: 'EXTRACT(jsonPayload.ok)'
"

ensure_counter_metric "pulsegif/mp4_downloads" \
  "PulseGIF MP4 downloads (non-bot)" \
  "${BASE_FILTER} AND jsonPayload.event=\"download_mp4\" AND jsonPayload.ok=true"

ensure_counter_metric "pulsegif/apk_downloads" \
  "PulseGIF APK release redirects (non-bot)" \
  "${BASE_FILTER} AND jsonPayload.event=\"apk_download\""

ensure_yaml_metric "pulsegif/rate_limited" "
description: PulseGIF rate-limited or busy responses by normalized route
filter: '${BASE_FILTER} AND jsonPayload.event=\"rate_limited\"'
metricDescriptor:
  metricKind: DELTA
  valueType: INT64
  labels:
    - key: route
      valueType: STRING
      description: Normalized route label
labelExtractors:
  route: 'EXTRACT(jsonPayload.route)'
"

ensure_yaml_metric "pulsegif/convert_duration_ms" "
description: PulseGIF successful GIF conversion duration in milliseconds
filter: '${BASE_FILTER} AND jsonPayload.event=\"convert\" AND jsonPayload.ok=true'
valueExtractor: 'EXTRACT(jsonPayload.durationMs)'
metricDescriptor:
  metricKind: DELTA
  valueType: DISTRIBUTION
  unit: ms
bucketOptions:
  exponentialBuckets:
    numFiniteBuckets: 20
    growthFactor: 1.5
    scale: 100
"

# 4. Enable Log Analytics on _Default bucket (keeps 30-day free retention)
ANALYTICS_ENABLED="$(gcloud logging buckets describe _Default --location=global --project="$PROJECT_ID" --format="value(analyticsEnabled)" --quiet)"
if [[ "$ANALYTICS_ENABLED" == "True" || "$ANALYTICS_ENABLED" == "true" ]]; then
  echo "Log Analytics already enabled on _Default bucket"
else
  echo "Enabling Log Analytics on _Default bucket"
  gcloud logging buckets update _Default --location=global --enable-analytics --project="$PROJECT_ID" --quiet
fi

# 5. Cloud Monitoring dashboard
if gcloud monitoring dashboards list --project="$PROJECT_ID" --filter='displayName="PulseGIF Overview"' --format="value(name)" --quiet | grep -q .; then
  echo "Dashboard already exists: PulseGIF Overview"
else
  echo "Creating dashboard: PulseGIF Overview"
  gcloud monitoring dashboards create --config-from-file="${SCRIPT_DIR}/dashboard.json" --project="$PROJECT_ID" --quiet
fi

# 6. Uptime check (HTTPS GET /api/health every 5 min from 3 regions)
if gcloud monitoring uptime list-configs --project="$PROJECT_ID" --filter='displayName="PulseGIF Health Check"' --format="value(name)" --quiet | grep -q .; then
  echo "Uptime check already exists: PulseGIF Health Check"
else
  echo "Creating uptime check: PulseGIF Health Check"
  gcloud monitoring uptime create "PulseGIF Health Check" \
    --project="$PROJECT_ID" \
    --resource-type="uptime-url" \
    --resource-labels="host=${DOMAIN},project_id=${PROJECT_ID}" \
    --protocol="https" \
    --path="/api/health" \
    --port=443 \
    --period=5 \
    --timeout=10 \
    --regions="usa-oregon,usa-iowa,europe" \
    --status-classes="2xx" \
    --quiet
fi

# 7. Notification channel + Alert policies (only when ALERT_EMAIL is provided)
if [[ -n "$ALERT_EMAIL" ]]; then
  EXISTING_CH="$(gcloud alpha monitoring channels list --project="$PROJECT_ID" --filter="type=\"email\" AND labels.email_address=\"${ALERT_EMAIL}\"" --format="value(name)" --quiet | head -n 1 || true)"
  if [[ -z "$EXISTING_CH" ]]; then
    echo "Creating email notification channel for $ALERT_EMAIL"
    EXISTING_CH="$(gcloud alpha monitoring channels create \
      --display-name="PulseGIF Alerts Email" \
      --type="email" \
      --channel-labels="email_address=${ALERT_EMAIL}" \
      --project="$PROJECT_ID" \
      --format="value(name)" \
      --quiet)"
  fi
  echo "Using notification channel: $EXISTING_CH"
  CHANNEL_JSON="\"notificationChannels\": [\"${EXISTING_CH}\"],"
else
  echo "ALERT_EMAIL not set; skipping email notification channel creation."
  CHANNEL_JSON=""
fi

ensure_alert_policy() {
  local display_name="$1"
  local body="$2"
  if gcloud alpha monitoring policies list --project="$PROJECT_ID" --filter="displayName=\"${display_name}\"" --format="value(name)" --quiet | grep -q .; then
    echo "Alert policy exists: $display_name"
    return
  fi
  local tmp
  tmp="$(mktemp --suffix=.json)"
  printf '%s\n' "$body" > "$tmp"
  echo "Creating alert policy: $display_name"
  gcloud alpha monitoring policies create --policy-from-file="$tmp" --project="$PROJECT_ID" --quiet
  rm -f "$tmp"
}

UPTIME_ID="$(gcloud monitoring uptime list-configs --project="$PROJECT_ID" --filter='displayName="PulseGIF Health Check"' --format="value(name)" --quiet | head -n 1 | awk -F/ '{print $NF}')"
if [[ -n "$UPTIME_ID" ]]; then
  ensure_alert_policy "PulseGIF: Uptime Check Failing (>5m)" "{
    \"displayName\": \"PulseGIF: Uptime Check Failing (>5m)\",
    \"combiner\": \"OR\",
    ${CHANNEL_JSON}
    \"conditions\": [{
      \"displayName\": \"Health check failing from >1 region\",
      \"conditionThreshold\": {
        \"filter\": \"metric.type=\\\"monitoring.googleapis.com/uptime_check/check_passed\\\" AND resource.type=\\\"uptime_url\\\" AND metric.label.check_id=\\\"${UPTIME_ID}\\\"\",
        \"aggregations\": [{
          \"alignmentPeriod\": \"300s\",
          \"crossSeriesReducer\": \"REDUCE_COUNT_FALSE\",
          \"perSeriesAligner\": \"ALIGN_NEXT_OLDER\",
          \"groupByFields\": [\"resource.label.project_id\", \"resource.label.host\"]
        }],
        \"comparison\": \"COMPARISON_GT\",
        \"thresholdValue\": 1,
        \"duration\": \"300s\"
      }
    }]
  }"
fi

ensure_alert_policy "PulseGIF: 5xx Ratio >5% (10m)" "{
  \"displayName\": \"PulseGIF: 5xx Ratio >5% (10m)\",
  \"combiner\": \"OR\",
  ${CHANNEL_JSON}
  \"conditions\": [{
    \"displayName\": \"5xx response ratio above 5%\",
    \"conditionThreshold\": {
      \"filter\": \"metric.type=\\\"run.googleapis.com/request_count\\\" AND resource.type=\\\"cloud_run_revision\\\" AND resource.label.service_name=\\\"${SERVICE_NAME}\\\" AND metric.label.response_code_class=\\\"5xx\\\"\",
      \"denominatorFilter\": \"metric.type=\\\"run.googleapis.com/request_count\\\" AND resource.type=\\\"cloud_run_revision\\\" AND resource.label.service_name=\\\"${SERVICE_NAME}\\\"\",
      \"aggregations\": [{
        \"alignmentPeriod\": \"600s\",
        \"perSeriesAligner\": \"ALIGN_RATE\",
        \"crossSeriesReducer\": \"REDUCE_SUM\"
      }],
      \"denominatorAggregations\": [{
        \"alignmentPeriod\": \"600s\",
        \"perSeriesAligner\": \"ALIGN_RATE\",
        \"crossSeriesReducer\": \"REDUCE_SUM\"
      }],
      \"comparison\": \"COMPARISON_GT\",
      \"thresholdValue\": 0.05,
      \"duration\": \"600s\"
    }
  }]
}"

ensure_alert_policy "PulseGIF: Conversion Failure Rate >25% (30m, >=5)" "{
  \"displayName\": \"PulseGIF: Conversion Failure Rate >25% (30m, >=5)\",
  \"combiner\": \"OR\",
  ${CHANNEL_JSON}
  \"conditions\": [{
    \"displayName\": \"Conversion failure ratio >25% with >=5 attempts\",
    \"conditionMonitoringQueryLanguage\": {
      \"query\": \"fetch cloud_run_revision | metric 'logging.googleapis.com/user/pulsegif/conversions' | filter resource.service_name == '${SERVICE_NAME}' | align delta(30m) | every 5m | { failed: filter metric.ok == 'false' | group_by [], [v: sum(val())] ; total: group_by [], [v: sum(val())] } | join | value [ratio: val(0) / val(1), total: val(1)] | filter val(1) >= 5 | condition val(0) > 0.25\",
      \"duration\": \"0s\"
    }
  }]
}"

ensure_alert_policy "PulseGIF: Convert p95 Latency >30s (15m)" "{
  \"displayName\": \"PulseGIF: Convert p95 Latency >30s (15m)\",
  \"combiner\": \"OR\",
  ${CHANNEL_JSON}
  \"conditions\": [{
    \"displayName\": \"Conversion p95 duration > 30000 ms\",
    \"conditionThreshold\": {
      \"filter\": \"metric.type=\\\"logging.googleapis.com/user/pulsegif/convert_duration_ms\\\" AND resource.type=\\\"cloud_run_revision\\\" AND resource.label.service_name=\\\"${SERVICE_NAME}\\\"\",
      \"aggregations\": [{
        \"alignmentPeriod\": \"900s\",
        \"perSeriesAligner\": \"ALIGN_DELTA\",
        \"crossSeriesReducer\": \"REDUCE_PERCENTILE_95\"
      }],
      \"comparison\": \"COMPARISON_GT\",
      \"thresholdValue\": 30000,
      \"duration\": \"900s\"
    }
  }]
}"

ensure_alert_policy "PulseGIF: Rate-Limited Spike (>200 in 10m)" "{
  \"displayName\": \"PulseGIF: Rate-Limited Spike (>200 in 10m)\",
  \"combiner\": \"OR\",
  ${CHANNEL_JSON}
  \"conditions\": [{
    \"displayName\": \"Rate-limited events > 200 in 10m\",
    \"conditionThreshold\": {
      \"filter\": \"metric.type=\\\"logging.googleapis.com/user/pulsegif/rate_limited\\\" AND resource.type=\\\"cloud_run_revision\\\" AND resource.label.service_name=\\\"${SERVICE_NAME}\\\"\",
      \"aggregations\": [{
        \"alignmentPeriod\": \"600s\",
        \"perSeriesAligner\": \"ALIGN_DELTA\",
        \"crossSeriesReducer\": \"REDUCE_SUM\"
      }],
      \"comparison\": \"COMPARISON_GT\",
      \"thresholdValue\": 200,
      \"duration\": \"0s\"
    }
  }]
}"

# 8. Optional billing budget ($5/month at 50/90/100%)
BILLING_ACCOUNT="$(gcloud billing projects describe "$PROJECT_ID" --format="value(billingAccountName)" --quiet 2>/dev/null || true)"
if [[ -n "$BILLING_ACCOUNT" ]]; then
  if gcloud billing budgets list --billing-account="$BILLING_ACCOUNT" --filter='displayName="PulseGIF Monthly Budget ($5)"' --format="value(name)" --quiet 2>/dev/null | grep -q .; then
    echo "Billing budget already exists"
  else
    echo "Creating billing budget (\$5/month: 50%, 90%, 100%)..."
    gcloud billing budgets create \
      --billing-account="$BILLING_ACCOUNT" \
      --display-name="PulseGIF Monthly Budget (\$5)" \
      --budget-amount="$BUDGET_AMOUNT" \
      --filter-projects="projects/${PROJECT_ID}" \
      --threshold-rule=percent=0.5 \
      --threshold-rule=percent=0.9 \
      --threshold-rule=percent=1.0 \
      --quiet || echo "Note: billing budget creation skipped (check billingbudgets API / IAM permissions)."
  fi
fi

echo "==> Observability setup complete."
