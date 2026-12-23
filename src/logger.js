'use strict';

const TRACE_ID_RE = /^([0-9a-fA-F]{16,64})(?:\/|;|$)/;

function extractTraceId(headerValue) {
  if (typeof headerValue !== 'string') {
    return null;
  }
  const trimmed = headerValue.trim();
  const match = TRACE_ID_RE.exec(trimmed);
  return match ? match[1] : null;
}

function createLogger({
  write = (line) => process.stdout.write(`${line}\n`),
  nowFn = () => Date.now(),
  projectId,
} = {}) {
  const emit = (severity, message, fields = {}) => {
    const entry = {
      severity,
      message,
      timestamp: new Date(nowFn()).toISOString(),
    };

    let traceId = null;
    for (const [key, value] of Object.entries(fields)) {
      if (value === undefined) continue;
      if (key === 'traceId') {
        traceId = value;
        continue;
      }
      if (key === 'traceHeader') {
        if (!traceId) traceId = extractTraceId(value);
        continue;
      }
      entry[key] = value;
    }

    const effectiveProjectId =
      projectId !== undefined ? projectId : process.env.GOOGLE_CLOUD_PROJECT;
    if (traceId && effectiveProjectId) {
      entry['logging.googleapis.com/trace'] = `projects/${effectiveProjectId}/traces/${traceId}`;
    }

    write(JSON.stringify(entry));
  };

  return {
    info: (message, fields) => emit('INFO', message, fields),
    warn: (message, fields) => emit('WARNING', message, fields),
    error: (message, fields) => emit('ERROR', message, fields),
    event: (name, fields = {}) => emit('INFO', name, { ...fields, type: 'analytics', event: name }),
  };
}

module.exports = {
  createLogger,
  extractTraceId,
};
