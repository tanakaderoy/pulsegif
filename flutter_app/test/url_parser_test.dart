import 'package:flutter_test/flutter_test.dart';
import 'package:pulse_gif/src/models/tweet_media.dart';
import 'package:pulse_gif/src/services/gif_api_client.dart';
import 'package:pulse_gif/src/services/url_parser.dart';

void main() {
  const vectors = <(String, String?)>[
    (
      'https://x.com/KW7MD8FEWT7lMXx/status/1773005814061511090',
      '1773005814061511090',
    ),
    (
      'http://www.twitter.com/user_1/status/1773005814061511090/video/1?s=20&t=Abc#top',
      '1773005814061511090',
    ),
    (
      'mobile.twitter.com/i/web/status/1773005814061511090',
      '1773005814061511090',
    ),
    ('https://mobile.x.com/status/1773005814061511090/', '1773005814061511090'),
    (
      'https://fxtwitter.com/user/status/1773005814061511090/photo/1',
      '1773005814061511090',
    ),
    (
      'https://vxtwitter.com/user/status/1773005814061511090?s=46',
      '1773005814061511090',
    ),
    (
      'https://fixupx.com/user/status/1773005814061511090',
      '1773005814061511090',
    ),
    (
      'Love this clip 😂\nhttps://x.com/user/status/1773005814061511090?s=20&t=xyz.',
      '1773005814061511090',
    ),
    ('  1773005814061511090  ', '1773005814061511090'),
    ('2025', null),
    ('123456789', null),
    ('https://evil-x.com/user/status/1773005814061511090', null),
    ('https://notx.com/user/status/1773005814061511090', null),
    ('https://x.com.evil.com/user/status/1773005814061511090', null),
    ('https://evil.com@x.com/user/status/1773005814061511090', null),
    (
      'https://example.com/?next=https://x.com/user/status/1773005814061511090',
      null,
    ),
  ];

  test('URL parser matches all 16 canonical parity vectors', () {
    for (final (input, expected) in vectors) {
      final result = parseTweetInput(input);
      if (expected == null) {
        expect(result.isOk, isFalse, reason: 'Expected reject for $input');
        expect(result.errorCode, 'INVALID_URL');
      } else {
        expect(result.isOk, isTrue, reason: 'Expected match for $input');
        expect(result.tweetId, expected);
      }
    }
    expect(
      parseTweetInput('https://@x.com/u/status/1773005814061511090').isOk,
      isFalse,
    );
    expect(parseTweetInput('   ').errorCode, 'EMPTY_INPUT');
  });

  test('URL parser strips zero-width Unicode characters from pasted input', () {
    const dirtyUrl =
        '\uFEFF\u200Bhttps://x.com/KW7MD8FEWT7lMXx/status/\u200C1773005814061511090\u200D';
    final result = parseTweetInput(dirtyUrl);
    expect(result.isOk, isTrue);
    expect(result.tweetId, '1773005814061511090');

    final dirtyBareId = '\u200B1773005814061511090\uFEFF';
    final bareResult = parseTweetInput(dirtyBareId);
    expect(bareResult.isOk, isTrue);
    expect(bareResult.tweetId, '1773005814061511090');
  });

  test('Server URL validation trims slashes, checks octets, rejects query/fragment, and restricts http to local hosts', () {
    expect(
      normalizeAndValidateServerUrl(' https://example.com/ '),
      'https://example.com',
    );
    expect(
      normalizeAndValidateServerUrl('http://127.0.0.1:8080/'),
      'http://127.0.0.1:8080',
    );
    expect(
      normalizeAndValidateServerUrl('http://192.168.1.42:8080'),
      'http://192.168.1.42:8080',
    );
    expect(
      normalizeAndValidateServerUrl('http://192.168.999.999:8080'),
      isNull,
    );
    expect(normalizeAndValidateServerUrl('https://example.com?a=1'), isNull);
    expect(normalizeAndValidateServerUrl('https://example.com#frag'), isNull);
    expect(normalizeAndValidateServerUrl('http://example.com'), isNull);
    expect(normalizeAndValidateServerUrl('ftp://example.com'), isNull);
    expect(normalizeAndValidateServerUrl('not a url'), isNull);
  });

  test('Filename builder and size formatter match PRD contract', () {
    expect(
      buildDownloadFilename(
        authorHandle: '@KW7MD8FEWT7lMXx',
        tweetId: '1773005814061511090',
        quality: QualityPreset.compact,
      ),
      'pulsegif-KW7MD8FEWT7lMXx-1773005814061511090-compact.gif',
    );
    expect(formatBytes(842 * 1024), '842 KB');
    expect(formatBytes((2.4 * 1024 * 1024).round()), '2.4 MB');
  });
}
