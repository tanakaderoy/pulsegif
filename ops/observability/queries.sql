-- PulseGIF Log Analytics SQL queries (run in Cloud Logging -> Log Analytics)
-- Replace <VIEW> with your _Default bucket default view, e.g.:
--   `core-nomad-dtpdm.global._Default._Default`

-- 1. Daily unique visitors (distinct daily-rotating HMAC visitor hashes with page_view)
SELECT
  DATE(timestamp) AS day,
  COUNT(DISTINCT JSON_VALUE(json_payload.visitor)) AS unique_visitors
FROM `<VIEW>`
WHERE
  JSON_VALUE(json_payload.type) = 'analytics'
  AND JSON_VALUE(json_payload.event) = 'page_view'
GROUP BY day
ORDER BY day DESC;

-- 2. Daily page views, conversions, success rate, and downloads
SELECT
  DATE(timestamp) AS day,
  COUNTIF(JSON_VALUE(json_payload.event) = 'page_view') AS page_views,
  COUNTIF(JSON_VALUE(json_payload.event) = 'convert') AS conversions_total,
  COUNTIF(JSON_VALUE(json_payload.event) = 'convert' AND JSON_VALUE(json_payload.ok) = 'true') AS conversions_ok,
  SAFE_DIVIDE(
    COUNTIF(JSON_VALUE(json_payload.event) = 'convert' AND JSON_VALUE(json_payload.ok) = 'true'),
    COUNTIF(JSON_VALUE(json_payload.event) = 'convert')
  ) AS conversion_success_rate,
  COUNTIF(JSON_VALUE(json_payload.event) = 'download_mp4' AND JSON_VALUE(json_payload.ok) = 'true') AS mp4_downloads,
  COUNTIF(JSON_VALUE(json_payload.event) = 'apk_download') AS apk_downloads
FROM `<VIEW>`
WHERE JSON_VALUE(json_payload.type) = 'analytics'
GROUP BY day
ORDER BY day DESC;

-- 3. Daily conversion funnel (unique visitors: page_view -> resolve ok -> convert ok)
SELECT
  DATE(timestamp) AS day,
  COUNT(DISTINCT IF(JSON_VALUE(json_payload.event) = 'page_view', JSON_VALUE(json_payload.visitor), NULL)) AS visitors_page_view,
  COUNT(DISTINCT IF(JSON_VALUE(json_payload.event) = 'resolve' AND JSON_VALUE(json_payload.ok) = 'true', JSON_VALUE(json_payload.visitor), NULL)) AS visitors_resolve_ok,
  COUNT(DISTINCT IF(JSON_VALUE(json_payload.event) = 'convert' AND JSON_VALUE(json_payload.ok) = 'true', JSON_VALUE(json_payload.visitor), NULL)) AS visitors_convert_ok
FROM `<VIEW>`
WHERE JSON_VALUE(json_payload.type) = 'analytics'
GROUP BY day
ORDER BY day DESC;
