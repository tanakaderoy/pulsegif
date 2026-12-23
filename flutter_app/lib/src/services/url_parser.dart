const String kExamplePostUrl =
    'https://x.com/KW7MD8FEWT7lMXx/status/1773005814061511090';

const Set<String> _allowedHosts = {
  'x.com',
  'twitter.com',
  'mobile.twitter.com',
  'mobile.x.com',
  'fxtwitter.com',
  'vxtwitter.com',
  'fixupx.com',
};

final RegExp _bareIdRe = RegExp(r'^\d{10,25}$');
final RegExp _statusPathRe = RegExp(
  r'^/(?:[A-Za-z0-9_]{1,30}/status|i/web/status|i/status|status)/(\d{10,25})(?:/(?:video|photo)/\d+|/analytics)?/?$',
  caseSensitive: false,
);
final RegExp _hasSchemeRe = RegExp(r'^[a-zA-Z][a-zA-Z0-9+.-]*://');
final RegExp _zeroWidthRe = RegExp(r'[\u200B-\u200D\uFEFF]');

const Set<String> _leadingWrappers = {'(', '[', '<', '"', "'"};
const Set<String> _trailingWrappers = {
  ')',
  ']',
  '>',
  '"',
  "'",
  '.',
  ',',
  ';',
  '!',
  '?',
};

class UrlParseResult {
  const UrlParseResult.ok(this.tweetId) : isOk = true, errorCode = null;

  const UrlParseResult.error(this.errorCode) : isOk = false, tweetId = null;

  final bool isOk;
  final String? tweetId;
  final String? errorCode;
}

String _stripOuterWrappers(String token) {
  var start = 0;
  var end = token.length;
  while (start < end && _leadingWrappers.contains(token[start])) {
    start += 1;
  }
  while (end > start && _trailingWrappers.contains(token[end - 1])) {
    end -= 1;
  }
  return token.substring(start, end);
}

String _normalizeHost(String host) {
  final lower = host.toLowerCase();
  if (lower.startsWith('www.')) {
    return lower.substring(4);
  }
  return lower;
}

bool _startsWithAllowedHostAndSlash(String value) {
  final lower = value.toLowerCase();
  for (final host in _allowedHosts) {
    if (lower.startsWith('$host/') || lower.startsWith('www.$host/')) {
      return true;
    }
  }
  return false;
}

String? _tryExtractTweetIdFromToken(String rawToken) {
  final cleaned = _stripOuterWrappers(rawToken);
  if (cleaned.isEmpty) return null;

  var candidate = cleaned;
  if (!_hasSchemeRe.hasMatch(candidate)) {
    if (!_startsWithAllowedHostAndSlash(candidate)) {
      return null;
    }
    candidate = 'https://$candidate';
  }

  // Reject any '@' inside the authority substring (including empty userinfo like https://@x.com/...)
  final schemeSep = candidate.indexOf('://');
  if (schemeSep != -1) {
    final afterScheme = candidate.substring(schemeSep + 3);
    final authorityEnd = afterScheme.indexOf(RegExp(r'[/?#]'));
    final authority = authorityEnd == -1
        ? afterScheme
        : afterScheme.substring(0, authorityEnd);
    if (authority.contains('@')) {
      return null;
    }
  }

  final uri = Uri.tryParse(candidate);
  if (uri == null) return null;

  final scheme = uri.scheme.toLowerCase();
  if (scheme != 'http' && scheme != 'https') return null;
  if (uri.userInfo.isNotEmpty) return null;

  final host = _normalizeHost(uri.host);
  if (!_allowedHosts.contains(host)) return null;

  final match = _statusPathRe.firstMatch(uri.path);
  if (match == null) return null;

  return match.group(1);
}

/// Exact Dart mirror of the server allowlist URL parser.
/// Never scans inside query parameters, fragments, or foreign domain paths.
UrlParseResult parseTweetInput(String? input) {
  if (input == null) {
    return const UrlParseResult.error('EMPTY_INPUT');
  }

  final trimmed = input.replaceAll(_zeroWidthRe, '').trim();
  if (trimmed.isEmpty) {
    return const UrlParseResult.error('EMPTY_INPUT');
  }

  if (_bareIdRe.hasMatch(trimmed)) {
    return UrlParseResult.ok(trimmed);
  }

  final tokens = trimmed.split(RegExp(r'\s+'));
  for (final token in tokens) {
    final tweetId = _tryExtractTweetIdFromToken(token);
    if (tweetId != null) {
      return UrlParseResult.ok(tweetId);
    }
  }

  return const UrlParseResult.error('INVALID_URL');
}
