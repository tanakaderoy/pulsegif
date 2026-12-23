import 'dart:io';

import 'package:flutter/services.dart';

import 'downloader.dart';

class _IoBridge implements PlatformBridge {
  static const MethodChannel _channel = MethodChannel('com.pulsegif/native');

  @override
  bool get supportsNativeShare => Platform.isAndroid;

  @override
  bool get supportsServerSettings => Platform.isAndroid;

  @override
  bool get isMacOsPlatform => Platform.isMacOS;

  @override
  Future<void> saveGif(Uint8List bytes, String filename) async {
    if (!Platform.isAndroid) return;
    await _channel.invokeMethod<String>('saveGifToDownloads', {
      'bytes': bytes,
      'filename': filename,
    });
  }

  @override
  Future<void> saveMp4({
    required String url,
    required String filename,
    String? allowedServerHost,
  }) async {
    if (!Platform.isAndroid) return;
    await _channel.invokeMethod<String>('saveMp4ToDownloads', {
      'url': url,
      'filename': filename,
      'allowedServerHost': allowedServerHost ?? '',
    });
  }

  @override
  Future<void> shareGif(Uint8List bytes, String filename) async {
    if (!Platform.isAndroid) return;
    await _channel.invokeMethod<bool>('shareGif', {
      'bytes': bytes,
      'filename': filename,
    });
  }

  @override
  Future<String?> getInitialSharedText() async {
    if (!Platform.isAndroid) return null;
    try {
      return await _channel.invokeMethod<String>('getInitialSharedText');
    } on MissingPluginException {
      return null;
    }
  }

  @override
  void listenSharedText(void Function(String text) onText) {
    if (!Platform.isAndroid) return;
    _channel.setMethodCallHandler((call) async {
      if (call.method == 'onSharedText' && call.arguments is String) {
        onText(call.arguments as String);
      }
    });
  }

  @override
  Future<String?> getServerUrl() async {
    if (!Platform.isAndroid) return null;
    try {
      return await _channel.invokeMethod<String>('getServerUrl');
    } on MissingPluginException {
      return null;
    }
  }

  @override
  Future<void> setServerUrl(String? url) async {
    if (!Platform.isAndroid) return;
    await _channel.invokeMethod<bool>('setServerUrl', {'url': url});
  }
}

PlatformBridge createBridge() => _IoBridge();
