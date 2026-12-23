import 'dart:typed_data';

import 'downloader_stub.dart'
    if (dart.library.js_interop) 'downloader_web.dart'
    if (dart.library.io) 'downloader_io.dart'
    as impl;

abstract class PlatformBridge {
  bool get supportsNativeShare;
  bool get supportsServerSettings;
  bool get isMacOsPlatform;

  Future<void> saveGif(Uint8List bytes, String filename);
  Future<void> saveMp4({
    required String url,
    required String filename,
    String? allowedServerHost,
  });
  Future<void> shareGif(Uint8List bytes, String filename);
  Future<String?> getInitialSharedText();
  void listenSharedText(void Function(String text) onText);
  Future<String?> getServerUrl();
  Future<void> setServerUrl(String? url);
}

PlatformBridge createPlatformBridge() => impl.createBridge();
