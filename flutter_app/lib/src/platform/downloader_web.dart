import 'dart:async';
import 'dart:js_interop';
import 'dart:typed_data';

import 'package:web/web.dart' as web;

import 'downloader.dart';

class _WebBridge implements PlatformBridge {
  @override
  bool get supportsNativeShare => false;

  @override
  bool get supportsServerSettings => false;

  @override
  bool get isMacOsPlatform {
    final ua = web.window.navigator.userAgent.toLowerCase();
    return ua.contains('mac os x') || ua.contains('macintosh');
  }

  @override
  Future<void> saveGif(Uint8List bytes, String filename) async {
    final blob = web.Blob(
      <JSAny>[bytes.toJS].toJS,
      web.BlobPropertyBag(type: 'image/gif'),
    );
    final objectUrl = web.URL.createObjectURL(blob);
    final anchor = web.document.createElement('a') as web.HTMLAnchorElement;
    anchor.href = objectUrl;
    anchor.download = filename;
    anchor.style.display = 'none';
    web.document.body?.append(anchor);
    anchor.click();
    anchor.remove();

    Timer(const Duration(seconds: 2), () {
      web.URL.revokeObjectURL(objectUrl);
    });
  }

  @override
  Future<void> saveMp4({
    required String url,
    required String filename,
    String? allowedServerHost,
  }) async {
    final anchor = web.document.createElement('a') as web.HTMLAnchorElement;
    anchor.href = url;
    anchor.download = filename;
    anchor.style.display = 'none';
    web.document.body?.append(anchor);
    anchor.click();
    anchor.remove();
  }

  @override
  Future<void> shareGif(Uint8List bytes, String filename) async {}

  @override
  Future<String?> getInitialSharedText() async => null;

  @override
  void listenSharedText(void Function(String text) onText) {}

  @override
  Future<String?> getServerUrl() async => null;

  @override
  Future<void> setServerUrl(String? url) async {}
}

PlatformBridge createBridge() => _WebBridge();
