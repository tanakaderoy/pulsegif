import 'dart:typed_data';

import 'downloader.dart';

class _StubBridge implements PlatformBridge {
  @override
  bool get supportsNativeShare => false;

  @override
  bool get supportsServerSettings => false;

  @override
  bool get isMacOsPlatform => false;

  @override
  Future<void> saveGif(Uint8List bytes, String filename) async {}

  @override
  Future<void> saveMp4({
    required String url,
    required String filename,
    String? allowedServerHost,
  }) async {}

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

PlatformBridge createBridge() => _StubBridge();
