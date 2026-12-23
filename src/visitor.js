'use strict';

const crypto = require('node:crypto');

const BOT_UA_RE =
  /bot|crawl|spider|slurp|preview|monitor|curl|wget|python|go-http|headless|lighthouse|GoogleStackdriverMonitoring/i;

function classifyUserAgent(userAgent) {
  if (typeof userAgent !== 'string' || !userAgent.trim()) {
    return 'other';
  }
  const ua = userAgent.trim();
  if (/\b(?:dart|okhttp|dalvik|pulsegif)\b/i.test(ua)) {
    return 'android-app';
  }
  if (/\b(?:edg|edga|edgios)\//i.test(ua)) {
    return 'edge';
  }
  if (/\b(?:firefox|fxios)\//i.test(ua)) {
    return 'firefox';
  }
  if (/\b(?:chrome|crios)\//i.test(ua)) {
    return 'chrome';
  }
  if (/\bsafari\//i.test(ua)) {
    return 'safari';
  }
  return 'other';
}

function isLikelyBot(userAgent) {
  if (typeof userAgent !== 'string' || !userAgent.trim()) {
    return true;
  }
  return BOT_UA_RE.test(userAgent);
}

function utcDateKey(nowFn = () => Date.now()) {
  return new Date(nowFn()).toISOString().slice(0, 10);
}

function visitorHash(clientKey, userAgent, { secret, nowFn = () => Date.now() } = {}) {
  if (!secret || typeof secret !== 'string') {
    throw new Error('visitorHash requires a non-empty secret');
  }
  const uaFamily = classifyUserAgent(userAgent);
  const dateKey = utcDateKey(nowFn);
  const input = `${clientKey}|${uaFamily}|${dateKey}`;
  return crypto.createHmac('sha256', secret).update(input).digest('hex').slice(0, 16);
}

module.exports = {
  classifyUserAgent,
  isLikelyBot,
  visitorHash,
};
