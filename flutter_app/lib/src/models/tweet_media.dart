import 'dart:typed_data';

enum QualityPreset { original, compact }

enum MediaType { gif, video }

class TweetAuthor {
  const TweetAuthor({required this.name, required this.handle, this.avatarUrl});

  final String name;
  final String handle;
  final String? avatarUrl;

  factory TweetAuthor.fromJson(Map<String, dynamic> json) {
    final handle = (json['handle'] as String? ?? 'post').replaceAll('@', '');
    final name = (json['name'] as String?)?.trim();
    return TweetAuthor(
      name: (name != null && name.isNotEmpty) ? name : handle,
      handle: handle.isNotEmpty ? handle : 'post',
      avatarUrl: json['avatarUrl'] as String?,
    );
  }
}

class TweetMediaItem {
  const TweetMediaItem({
    required this.index,
    required this.id,
    required this.type,
    required this.mp4Url,
    this.thumbnailUrl,
    required this.width,
    required this.height,
    required this.durationSec,
    required this.tooLong,
    this.tooLongReason,
  });

  final int index;
  final String id;
  final MediaType type;
  final String mp4Url;
  final String? thumbnailUrl;
  final int width;
  final int height;
  final double durationSec;
  final bool tooLong;
  final String? tooLongReason;

  factory TweetMediaItem.fromJson(Map<String, dynamic> json) {
    final typeStr = (json['type'] as String? ?? 'video').toLowerCase();
    return TweetMediaItem(
      index: (json['index'] as num?)?.toInt() ?? 0,
      id: json['id'] as String? ?? 'item_0',
      type: typeStr == 'gif' ? MediaType.gif : MediaType.video,
      mp4Url: json['mp4Url'] as String? ?? '',
      thumbnailUrl: json['thumbnailUrl'] as String?,
      width: (json['width'] as num?)?.toInt() ?? 0,
      height: (json['height'] as num?)?.toInt() ?? 0,
      durationSec: (json['durationSec'] as num?)?.toDouble() ?? 0,
      tooLong: json['tooLong'] as bool? ?? false,
      tooLongReason: json['tooLongReason'] as String?,
    );
  }
}

class ResolvedTweet {
  const ResolvedTweet({
    required this.tweetId,
    required this.sourceTweetId,
    required this.url,
    required this.isQuotedFallback,
    required this.hasSkippedPhotos,
    required this.defaultSelectedIndex,
    required this.allTooLong,
    required this.author,
    required this.text,
    required this.items,
  });

  final String tweetId;
  final String sourceTweetId;
  final String url;
  final bool isQuotedFallback;
  final bool hasSkippedPhotos;
  final int defaultSelectedIndex;
  final bool allTooLong;
  final TweetAuthor author;
  final String text;
  final List<TweetMediaItem> items;

  factory ResolvedTweet.fromJson(Map<String, dynamic> json) {
    final rawItems = (json['items'] as List<dynamic>? ?? const [])
        .whereType<Map<String, dynamic>>()
        .map(TweetMediaItem.fromJson)
        .toList(growable: false);
    return ResolvedTweet(
      tweetId: json['tweetId'] as String? ?? '',
      sourceTweetId: json['sourceTweetId'] as String? ?? '',
      url: json['url'] as String? ?? '',
      isQuotedFallback: json['isQuotedFallback'] as bool? ?? false,
      hasSkippedPhotos: json['hasSkippedPhotos'] as bool? ?? false,
      defaultSelectedIndex:
          (json['defaultSelectedIndex'] as num?)?.toInt() ?? -1,
      allTooLong: json['allTooLong'] as bool? ?? false,
      author: TweetAuthor.fromJson(
        (json['author'] as Map<String, dynamic>?) ?? const {},
      ),
      text: json['text'] as String? ?? '',
      items: rawItems,
    );
  }
}

class ConvertedGif {
  const ConvertedGif({
    required this.bytes,
    required this.byteLength,
    required this.width,
    required this.height,
    required this.filename,
    required this.quality,
    required this.itemIndex,
  });

  final Uint8List bytes;
  final int byteLength;
  final int width;
  final int height;
  final String filename;
  final QualityPreset quality;
  final int itemIndex;
}

class PulseError implements Exception {
  const PulseError({
    required this.code,
    required this.headline,
    required this.message,
    this.isConnectionError = false,
  });

  final String code;
  final String headline;
  final String message;
  final bool isConnectionError;

  @override
  String toString() => message;
}

String sanitizeFilenameHandle(String raw) {
  final cleaned = raw
      .trim()
      .replaceFirst(RegExp(r'^@+'), '')
      .replaceAll(RegExp(r'[^A-Za-z0-9_]'), '');
  if (cleaned.isEmpty) return 'post';
  return cleaned.length > 30 ? cleaned.substring(0, 30) : cleaned;
}

String buildDownloadFilename({
  required String authorHandle,
  required String tweetId,
  int index = 0,
  int total = 1,
  QualityPreset quality = QualityPreset.original,
  String format = 'gif',
}) {
  final handle = sanitizeFilenameHandle(authorHandle);
  final safeId = RegExp(r'^\d{1,25}$').hasMatch(tweetId.trim())
      ? tweetId.trim()
      : 'clip';
  final ext = format == 'mp4' ? 'mp4' : 'gif';
  final itemPart = total > 1 ? '-${index + 1}' : '';
  final qualityPart = ext == 'gif' && quality == QualityPreset.compact
      ? '-compact'
      : '';
  return 'pulsegif-$handle-$safeId$itemPart$qualityPart.$ext';
}

String formatBytes(int bytes) {
  if (bytes < 1024 * 1024) {
    final kb = (bytes / 1024).round();
    return '$kb KB';
  }
  final mb = bytes / (1024 * 1024);
  return '${mb.toStringAsFixed(1)} MB';
}

String formatDurationShort(double durationSec) {
  final total = durationSec.round().clamp(0, 3599);
  final mins = total ~/ 60;
  final secs = total % 60;
  return '$mins:${secs.toString().padLeft(2, '0')}';
}

String formatDurationDecimal(double durationSec) {
  if (durationSec <= 0) return '';
  return '${durationSec.toStringAsFixed(1)} s';
}
