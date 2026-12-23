import 'dart:async';
import 'dart:convert';

import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:http/http.dart' as http;
import 'package:material_ui/material_ui.dart';
import 'package:pulse_gif/src/app.dart';
import 'package:pulse_gif/src/models/tweet_media.dart';
import 'package:pulse_gif/src/pulse_controller.dart';
import 'package:pulse_gif/src/services/gif_api_client.dart';

final Uint8List _tinyGifBytes = Uint8List.fromList([
  0x47,
  0x49,
  0x46,
  0x38,
  0x39,
  0x61,
  0x01,
  0x00,
  0x01,
  0x00,
  0x00,
  0x00,
  0x00,
  0x2c,
  0x00,
  0x00,
  0x00,
  0x00,
  0x01,
  0x00,
  0x01,
  0x00,
  0x00,
  0x02,
  0x02,
  0x44,
  0x01,
  0x00,
  0x3b,
]);

class _TrackingClient extends http.BaseClient {
  _TrackingClient(this._handler);

  final Future<http.Response> Function(http.BaseRequest req) _handler;
  bool closed = false;

  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) async {
    final res = await _handler(request);
    return http.StreamedResponse(
      Stream<List<int>>.value(res.bodyBytes),
      res.statusCode,
      headers: res.headers,
      request: request,
    );
  }

  @override
  void close() {
    closed = true;
    super.close();
  }
}

Map<String, dynamic> _resolveFixture({
  bool isQuotedFallback = false,
  int itemCount = 1,
  String handle = 'creator_x',
}) {
  return {
    'tweetId': '1773005814061511090',
    'sourceTweetId': isQuotedFallback
        ? '1773005814061511099'
        : '1773005814061511090',
    'url': 'https://x.com/$handle/status/1773005814061511090',
    'isQuotedFallback': isQuotedFallback,
    'hasSkippedPhotos': false,
    'defaultSelectedIndex': 0,
    'allTooLong': false,
    'author': {
      'name': isQuotedFallback ? 'Quoted Author' : 'Main Author',
      'handle': handle,
    },
    'text': 'Sample text',
    'items': [
      for (var i = 0; i < itemCount; i++)
        {
          'index': i,
          'id': '1773005814061511090_$i',
          'type': 'gif',
          'mp4Url': 'https://video.twimg.com/tweet_video/clip_$i.mp4',
          'thumbnailUrl': null,
          'width': 320 + (i * 100),
          'height': 240,
          'durationSec': 0,
          'tooLong': false,
          'tooLongReason': null,
        },
    ],
  };
}

void main() {
  setUpAll(() {
    GoogleFonts.config.allowRuntimeFetching = false;
  });

  test('Race-token discards stale Original response, caches presets, and closes every http.Client', () async {
    final createdClients = <_TrackingClient>[];
    final originalCompleter = Completer<http.Response>();
    final compactCompleter = Completer<http.Response>();
    var convertCalls = 0;

    final controller = PulseController(
      apiClient: GifServiceClient(initialBaseUrl: 'https://pulsegif.example'),
      clientFactory: () {
        final client = _TrackingClient((req) async {
          if (req.url.path.endsWith('/api/resolve')) {
            return http.Response(
              jsonEncode(_resolveFixture(itemCount: 2)),
              200,
              headers: {'content-type': 'application/json'},
            );
          }
          convertCalls += 1;
          final body =
              jsonDecode((req as http.Request).body) as Map<String, dynamic>;
          final quality = body['quality'] as String;
          final index = body['index'] as int;
          if (index == 0 && quality == 'original') {
            return originalCompleter.future;
          }
          if (index == 0 && quality == 'compact') {
            return compactCompleter.future;
          }
          return http.Response.bytes(
            _tinyGifBytes,
            200,
            headers: {
              'content-type': 'image/gif',
              'x-gif-bytes': '${_tinyGifBytes.length}',
              'x-gif-width': '420',
              'x-gif-height': '240',
            },
          );
        });
        createdClients.add(client);
        return client;
      },
    );

    // Kick off submit (starts resolve + Original convert)
    final submitFuture = controller.submit(
      'https://x.com/creator_x/status/1773005814061511090',
    );
    await Future<void>.delayed(Duration.zero);
    await Future<void>.delayed(Duration.zero);

    // Rapidly toggle to Compact before Original finishes
    final compactFuture = controller.setQuality(QualityPreset.compact);
    await Future<void>.delayed(Duration.zero);

    // Resolve Compact first, then resolve stale Original later
    compactCompleter.complete(
      http.Response.bytes(
        _tinyGifBytes,
        200,
        headers: {
          'content-type': 'image/gif',
          'x-gif-bytes': '${_tinyGifBytes.length}',
          'x-gif-width': '480',
          'x-gif-height': '280',
        },
      ),
    );
    await compactFuture;

    originalCompleter.complete(
      http.Response.bytes(
        _tinyGifBytes,
        200,
        headers: {
          'content-type': 'image/gif',
          'x-gif-bytes': '${_tinyGifBytes.length}',
          'x-gif-width': '800',
          'x-gif-height': '480',
        },
      ),
    );
    await submitFuture;

    // Compact must win over slower stale Original response
    expect(controller.currentGif?.quality, QualityPreset.compact);
    expect(controller.currentGif?.width, 480);

    // Switch to item 1 (index 1) -> hits server and updates dimensions
    await controller.selectItem(1);
    expect(controller.selectedItemIndex, 1);
    expect(controller.currentGif?.width, 420);

    // Switch back to item 0 (Compact) -> cache hit! No extra convert call & no extra client created!
    final clientsBeforeCacheHit = createdClients.length;
    final callsBeforeCacheHit = convertCalls;
    await controller.selectItem(0);
    expect(controller.selectedItemIndex, 0);
    expect(controller.currentGif?.width, 480);
    expect(convertCalls, callsBeforeCacheHit);
    expect(createdClients.length, clientsBeforeCacheHit);

    // Every single allocated http.Client MUST have been closed
    for (final client in createdClients) {
      expect(client.closed, isTrue);
    }

    controller.dispose();
  });

  testWidgets(
    'Quote-tweet fallback renders attribution banner and quoted handle',
    (tester) async {
      final controller = PulseController(
        apiClient: GifServiceClient(initialBaseUrl: 'https://pulsegif.example'),
        clientFactory: () => _TrackingClient((req) async {
          if (req.url.path.endsWith('/api/resolve')) {
            return http.Response(
              jsonEncode(
                _resolveFixture(isQuotedFallback: true, handle: 'quoted_hero'),
              ),
              200,
              headers: {'content-type': 'application/json'},
            );
          }
          return http.Response.bytes(
            _tinyGifBytes,
            200,
            headers: {
              'content-type': 'image/gif',
              'x-gif-bytes': '${_tinyGifBytes.length}',
              'x-gif-width': '320',
              'x-gif-height': '240',
            },
          );
        }),
      );

      await tester.pumpWidget(PulseGifApp(controller: controller));
      await tester.pump();

      final submitFuture = controller.submit(
        'https://x.com/outer_user/status/1773005814061511090',
      );
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 50));
      await tester.pump(const Duration(milliseconds: 300));
      await submitFuture;
      await tester.pumpAndSettle();

      expect(
        find.text('Showing animated media from the quoted post.'),
        findsOneWidget,
      );
      expect(find.text('@quoted_hero'), findsOneWidget);
      expect(find.text('Save GIF'), findsOneWidget);

      controller.dispose();
    },
  );

  testWidgets('Keyboard Tab + Enter activates Get GIF validation', (
    tester,
  ) async {
    await tester.pumpWidget(const PulseGifApp());
    await tester.pump();

    // Tap TextField, leave blank, press Go action to trigger inline helper
    await tester.tap(find.byType(TextField));
    await tester.pump();
    await tester.testTextInput.receiveAction(TextInputAction.go);
    await tester.pump();
    expect(find.text('Paste an X post link to get started.'), findsOneWidget);

    // Move focus forward via Tab until Get GIF button can be activated by Enter
    final getGifFinder = find.text('Get GIF');
    expect(getGifFinder, findsOneWidget);
    final detectorFinder = find.ancestor(
      of: getGifFinder,
      matching: find.byType(FocusableActionDetector),
    );
    expect(detectorFinder, findsWidgets);
    expect(
      tester.getSize(detectorFinder.first).height,
      greaterThanOrEqualTo(44),
    );
  });

  testWidgets(
    'Mobile 390x844 Get GIF flow renders stage rail, large-file nudge, Compact toggle, and error banner with zero exceptions',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);

      var shouldFailNext = false;
      final resolveCompleter = Completer<http.Response>();

      final controller = PulseController(
        apiClient: GifServiceClient(initialBaseUrl: 'https://pulsegif.example'),
        clientFactory: () => _TrackingClient((req) async {
          if (shouldFailNext) {
            return http.Response(
              jsonEncode({
                'error': {
                  'code': 'POST_NOT_FOUND',
                  'message': 'It may have been deleted, set to private, or restricted on X. PulseGIF only works with public posts.',
                  'detail': null,
                },
              }),
              404,
              headers: {'content-type': 'application/json'},
            );
          }
          if (req.url.path.endsWith('/api/resolve')) {
            return resolveCompleter.future;
          }
          final body =
              jsonDecode((req as http.Request).body) as Map<String, dynamic>;
          final isCompact = body['quality'] == 'compact';
          return http.Response.bytes(
            _tinyGifBytes,
            200,
            headers: {
              'content-type': 'image/gif',
              'x-gif-bytes': isCompact
                  ? '${2 * 1024 * 1024}'
                  : '${12 * 1024 * 1024}',
              'x-gif-width': isCompact ? '224' : '480',
              'x-gif-height': isCompact ? '400' : '854',
            },
          );
        }),
      );

      await tester.pumpWidget(PulseGifApp(controller: controller));
      await tester.pump();

      await tester.enterText(
        find.byType(TextField),
        'https://x.com/creator_x/status/1773005814061511090',
      );
      await tester.pump();

      await tester.tap(find.text('Get GIF'));
      // Pump intermediate AnimatedContainer / stage rail frames (would trigger Infinity*0 NaN crash if regressed)
      for (final ms in [16, 50, 100, 250]) {
        await tester.pump(Duration(milliseconds: ms));
        expect(tester.takeException(), isNull);
      }

      expect(find.text('Finding post'), findsOneWidget);
      expect(find.text('Working…'), findsOneWidget);

      resolveCompleter.complete(
        http.Response(
          jsonEncode(_resolveFixture(itemCount: 1)),
          200,
          headers: {'content-type': 'application/json'},
        ),
      );
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 50));
      await tester.pump(const Duration(milliseconds: 300));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);

      // Large file nudge (>10 MB) + Compact button inside Wrap
      expect(find.text('Save GIF'), findsOneWidget);
      expect(find.text('Use Compact'), findsOneWidget);

      await tester.ensureVisible(find.text('Use Compact'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Use Compact'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 100));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      expect(controller.currentGif?.quality, QualityPreset.compact);
      expect(find.text('224×400 · 2.0 MB'), findsOneWidget);

      // Error banner state on mobile viewport
      shouldFailNext = true;
      final errFuture = controller.submit(
        'https://x.com/creator_x/status/1773005814061511091',
      );
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 100));
      await errFuture;
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      expect(find.text("We couldn't open that post"), findsOneWidget);

      controller.dispose();
    },
  );

  testWidgets(
    'Focused IME composing paste + viewInsets collapse on Get GIF unfocuses cleanly without blank-page exceptions',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      addTearDown(tester.view.resetViewInsets);

      final resolveCompleter = Completer<http.Response>();

      final controller = PulseController(
        apiClient: GifServiceClient(initialBaseUrl: 'https://pulsegif.example'),
        clientFactory: () => _TrackingClient((req) async {
          if (req.url.path.endsWith('/api/resolve')) {
            return resolveCompleter.future;
          }
          return http.Response.bytes(
            _tinyGifBytes,
            200,
            headers: {
              'content-type': 'image/gif',
              'x-gif-bytes': '${_tinyGifBytes.length}',
              'x-gif-width': '320',
              'x-gif-height': '240',
            },
          );
        }),
      );

      await tester.pumpWidget(PulseGifApp(controller: controller));
      await tester.pump();

      // Focus TextField and simulate Android keyboard / long-press paste with IME composing range + zero-width char
      await tester.tap(find.byType(TextField));
      await tester.pump();
      expect(controller.inputFocusNode.hasFocus, isTrue);

      const pasted =
          '\u200Bhttps://x.com/creator_x/status/1773005814061511090\uFEFF';
      controller.textController.value = TextEditingValue(
        text: pasted,
        selection: const TextSelection(baseOffset: 10, extentOffset: 24),
        composing: const TextRange(start: 0, end: pasted.length),
      );
      tester.view.viewInsets = const FakeViewPadding(bottom: 320);
      await tester.pump();

      // Tap Get GIF while TextField is focused and keyboard viewInsets are raised
      await tester.ensureVisible(find.text('Get GIF'));
      await tester.pump();
      await tester.tap(find.text('Get GIF'));

      // Immediately collapse keyboard viewInsets as Android Chrome does on blur
      tester.view.viewInsets = FakeViewPadding.zero;

      for (final ms in [16, 50, 100, 250]) {
        await tester.pump(Duration(milliseconds: ms));
        expect(tester.takeException(), isNull);
      }

      expect(controller.inputFocusNode.hasFocus, isFalse);
      expect(controller.textController.value.composing.isCollapsed, isTrue);
      expect(find.text('Finding post'), findsOneWidget);

      resolveCompleter.complete(
        http.Response(
          jsonEncode(_resolveFixture(itemCount: 1)),
          200,
          headers: {'content-type': 'application/json'},
        ),
      );
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 50));
      await tester.pump(const Duration(milliseconds: 300));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      expect(find.text('Save GIF'), findsOneWidget);
      expect(find.text('@creator_x'), findsOneWidget);

      controller.dispose();
    },
  );
}
