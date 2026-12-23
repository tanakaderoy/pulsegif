import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;

import '../models/tweet_media.dart';

const String kDefaultServiceUrl = String.fromEnvironment(
  'API_BASE_URL',
  defaultValue: 'https://x-gif-saver-1058073287126.us-west2.run.app',
);

bool _isValidIpv4(String host) {
  final parts = host.split('.');
  if (parts.length != 4) return false;
  for (final part in parts) {
    if (part.isEmpty || part.length > 3) return false;
    final val = int.tryParse(part);
    if (val == null ||
        val < 0 ||
        val > 255 ||
        !RegExp(r'^\d+$').hasMatch(part)) {
      return false;
    }
  }
  return true;
}

/// Validates user-supplied server address on Android.
/// Returns normalized address without trailing slash, or null if invalid.
String? normalizeAndValidateServerUrl(String raw) {
  final trimmed = raw.trim().replaceAll(RegExp(r'/+$'), '');
  if (trimmed.isEmpty) return null;

  final uri = Uri.tryParse(trimmed);
  if (uri == null || !uri.hasAuthority || uri.host.isEmpty) {
    return null;
  }
  if (uri.userInfo.isNotEmpty) return null;
  if (uri.hasQuery ||
      uri.hasFragment ||
      trimmed.contains('?') ||
      trimmed.contains('#')) {
    return null;
  }

  final scheme = uri.scheme.toLowerCase();
  final host = uri.host.toLowerCase();
  if (scheme == 'https') {
    return uri.toString().replaceAll(RegExp(r'/+$'), '');
  }
  if (scheme == 'http') {
    final isLocalHost =
        host == 'localhost' ||
        host == '127.0.0.1' ||
        host == '10.0.2.2' ||
        (host.startsWith('192.168.') && _isValidIpv4(host));
    if (isLocalHost) {
      return uri.toString().replaceAll(RegExp(r'/+$'), '');
    }
  }
  return null;
}

PulseError mapCodeToPulseError(
  String code, {
  String? serverMessage,
  bool isCustomServer = false,
}) {
  switch (code) {
    case 'EMPTY_INPUT':
      return const PulseError(
        code: 'EMPTY_INPUT',
        headline: 'Paste an X post link',
        message: 'Paste an X post link to get started.',
      );
    case 'INVALID_URL':
      return const PulseError(
        code: 'INVALID_URL',
        headline: "That doesn't look like an X post link",
        message: 'Copy a link from an X post (like x.com/…/status/…) and paste it here. You can also paste just the post ID.',
      );
    case 'POST_NOT_FOUND':
    case 'POST_RESTRICTED':
      return PulseError(
        code: code,
        headline: "We couldn't open that post",
        message: 'It may have been deleted, set to private, or restricted on X. PulseGIF only works with public posts.',
      );
    case 'NO_ANIMATED_MEDIA':
      return const PulseError(
        code: 'NO_ANIMATED_MEDIA',
        headline: 'No GIF or video found',
        message: 'This post only contains text or still photos. Paste a post with a GIF or short video clip instead.',
      );
    case 'QUOTED_POST_UNAVAILABLE':
      return const PulseError(
        code: 'QUOTED_POST_UNAVAILABLE',
        headline: "We couldn't reach the quoted post",
        message: "This post doesn't have a GIF of its own, and the quoted post may be deleted or private.",
      );
    case 'MEDIA_TOO_LARGE':
    case 'OUTPUT_TOO_LARGE':
      return PulseError(
        code: code,
        headline: 'This clip is too large to convert',
        message: serverMessage ?? 'Its resolution or file size is higher than we can convert smoothly right now. You can still download the original video below.',
      );
    case 'UNSUPPORTED_MEDIA':
      return PulseError(
        code: code,
        headline: "This clip couldn't be converted",
        message: serverMessage ?? "This clip couldn't be converted. You can still try the original video below.",
      );
    case 'RATE_LIMITED':
    case 'SERVER_BUSY':
      return const PulseError(
        code: 'RATE_LIMITED',
        headline: 'Things are busy right now',
        message: 'Please wait a few seconds and try again. Everything stays free — we just pace requests so it stays fast for everyone.',
      );
    case 'CONNECTION_ERROR':
      if (isCustomServer) {
        return const PulseError(
          code: 'CONNECTION_ERROR',
          headline: "Couldn't connect to that address",
          message: "Your custom server address didn't respond. Double-check the address or switch back to the default.",
          isConnectionError: true,
        );
      }
      return const PulseError(
        code: 'CONNECTION_ERROR',
        headline: "Couldn't reach this post right now",
        message: 'There may be a temporary connection hiccup. Please check your connection and try again in a moment.',
        isConnectionError: true,
      );
    case 'CONVERSION_TIMEOUT':
    case 'UPSTREAM_UNAVAILABLE':
    default:
      return PulseError(
        code: code,
        headline: "Couldn't reach this post right now",
        message: serverMessage ?? 'There may be a temporary connection hiccup. Please check your connection and try again in a moment.',
      );
  }
}

class GifServiceClient {
  GifServiceClient({String? initialBaseUrl})
    : _overrideBaseUrl = kIsWeb ? null : initialBaseUrl;

  String? _overrideBaseUrl;

  String get defaultBaseUrl => kIsWeb ? '' : kDefaultServiceUrl;

  bool get isUsingCustomServer =>
      !kIsWeb && _overrideBaseUrl != null && _overrideBaseUrl!.isNotEmpty;

  String get activeBaseUrl {
    if (kIsWeb) return '';
    final override = _overrideBaseUrl;
    if (override != null && override.isNotEmpty) {
      return override;
    }
    return kDefaultServiceUrl;
  }

  void setOverrideBaseUrl(String? url) {
    if (kIsWeb) return;
    _overrideBaseUrl = (url == null || url.trim().isEmpty) ? null : url.trim();
  }

  Uri _buildUri(String path, [Map<String, String>? query]) {
    final base = activeBaseUrl;
    if (base.isEmpty) {
      return Uri(path: path, queryParameters: query);
    }
    final parsed = Uri.parse(base);
    final combinedPath = '${parsed.path.replaceAll(RegExp(r'/+$'), '')}$path';
    return parsed.replace(path: combinedPath, queryParameters: query);
  }

  PulseError _parseErrorResponse(http.Response res) {
    try {
      final decoded = jsonDecode(res.body);
      if (decoded is Map<String, dynamic>) {
        final err = decoded['error'];
        if (err is Map<String, dynamic>) {
          final code = err['code'] as String? ?? 'INTERNAL_ERROR';
          final message = err['message'] as String?;
          return mapCodeToPulseError(
            code,
            serverMessage: message,
            isCustomServer: isUsingCustomServer,
          );
        }
      }
    } catch (_) {
      // Fall through to generic plain-language error
    }

    if (res.statusCode == 429 || res.statusCode == 503) {
      return mapCodeToPulseError(
        'RATE_LIMITED',
        isCustomServer: isUsingCustomServer,
      );
    }
    if (res.statusCode == 404) {
      return mapCodeToPulseError(
        'POST_NOT_FOUND',
        isCustomServer: isUsingCustomServer,
      );
    }
    return mapCodeToPulseError(
      'UPSTREAM_UNAVAILABLE',
      isCustomServer: isUsingCustomServer,
    );
  }

  Future<ResolvedTweet> resolveTweet(
    String input, {
    required http.Client client,
  }) async {
    try {
      final response = await client
          .post(
            _buildUri('/api/resolve'),
            headers: const {'Content-Type': 'application/json'},
            body: jsonEncode({'input': input}),
          )
          .timeout(const Duration(seconds: 20));

      if (response.statusCode != 200) {
        throw _parseErrorResponse(response);
      }

      final decoded = jsonDecode(response.body) as Map<String, dynamic>;
      return ResolvedTweet.fromJson(decoded);
    } on PulseError {
      rethrow;
    } on TimeoutException {
      throw mapCodeToPulseError(
        'CONVERSION_TIMEOUT',
        isCustomServer: isUsingCustomServer,
      );
    } catch (_) {
      throw mapCodeToPulseError(
        'CONNECTION_ERROR',
        isCustomServer: isUsingCustomServer,
      );
    }
  }

  Future<ConvertedGif> convertGif({
    required ResolvedTweet tweet,
    required TweetMediaItem item,
    required QualityPreset quality,
    required http.Client client,
  }) async {
    try {
      final response = await client
          .post(
            _buildUri('/api/convert'),
            headers: const {'Content-Type': 'application/json'},
            body: jsonEncode({
              'tweetId': tweet.sourceTweetId.isNotEmpty
                  ? tweet.sourceTweetId
                  : tweet.tweetId,
              'authorHandle': tweet.author.handle,
              'index': item.index,
              'total': tweet.items.length,
              'mp4Url': item.mp4Url,
              'quality': quality == QualityPreset.compact
                  ? 'compact'
                  : 'original',
              'type': item.type == MediaType.gif ? 'gif' : 'video',
            }),
          )
          .timeout(const Duration(seconds: 75));

      if (response.statusCode != 200) {
        throw _parseErrorResponse(response);
      }

      final bytes = response.bodyBytes;
      final headerBytes =
          int.tryParse(response.headers['x-gif-bytes'] ?? '') ?? bytes.length;
      final headerWidth =
          int.tryParse(response.headers['x-gif-width'] ?? '') ?? item.width;
      final headerHeight =
          int.tryParse(response.headers['x-gif-height'] ?? '') ?? item.height;

      var filename = buildDownloadFilename(
        authorHandle: tweet.author.handle,
        tweetId: tweet.sourceTweetId.isNotEmpty
            ? tweet.sourceTweetId
            : tweet.tweetId,
        index: item.index,
        total: tweet.items.length,
        quality: quality,
        format: 'gif',
      );
      final disp = response.headers['content-disposition'];
      if (disp != null) {
        final match = RegExp(r'filename="([^"]+)"').firstMatch(disp);
        if (match != null && match.group(1)!.trim().isNotEmpty) {
          filename = match.group(1)!.trim();
        }
      }

      return ConvertedGif(
        bytes: bytes,
        byteLength: headerBytes,
        width: headerWidth,
        height: headerHeight,
        filename: filename,
        quality: quality,
        itemIndex: item.index,
      );
    } on PulseError {
      rethrow;
    } on TimeoutException {
      throw mapCodeToPulseError(
        'CONVERSION_TIMEOUT',
        isCustomServer: isUsingCustomServer,
      );
    } catch (_) {
      throw mapCodeToPulseError(
        'CONNECTION_ERROR',
        isCustomServer: isUsingCustomServer,
      );
    }
  }

  String buildMp4DownloadUrl(ResolvedTweet tweet, TweetMediaItem item) {
    return _buildUri('/api/download', {
      'format': 'mp4',
      'url': item.mp4Url,
      'index': '${item.index}',
      'total': '${tweet.items.length}',
      'tweetId': tweet.sourceTweetId.isNotEmpty
          ? tweet.sourceTweetId
          : tweet.tweetId,
      'authorHandle': tweet.author.handle,
    }).toString();
  }
}
