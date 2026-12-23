import 'dart:async';
import 'dart:collection';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:http/http.dart' as http;
import 'package:material_ui/material_ui.dart';

import 'models/tweet_media.dart';
import 'platform/downloader.dart';
import 'services/gif_api_client.dart';
import 'services/url_parser.dart';

enum ConversionStage { idle, findingPost, converting, ready }

class PulseController extends ChangeNotifier {
  PulseController({
    GifServiceClient? apiClient,
    PlatformBridge? platformBridge,
    http.Client Function()? clientFactory,
  }) : apiClient = apiClient ?? GifServiceClient(),
       platform = platformBridge ?? createPlatformBridge(),
       _clientFactory = clientFactory ?? http.Client.new {
    textController.addListener(_onTextChanged);
  }

  static const int _maxCacheEntries = 6;
  static const int _maxCacheBytes = 40 * 1024 * 1024;
  static const int largeFileWarningBytes = 10 * 1024 * 1024;
  static final RegExp _zeroWidthRe = RegExp(r'[\u200B-\u200D\uFEFF]');

  final GifServiceClient apiClient;
  final PlatformBridge platform;
  final http.Client Function() _clientFactory;
  final TextEditingController textController = TextEditingController();
  final FocusNode inputFocusNode = FocusNode();
  final ValueNotifier<ThemeMode> themeModeNotifier = ValueNotifier<ThemeMode>(
    ThemeMode.system,
  );

  final LinkedHashMap<String, ConvertedGif> _cache = LinkedHashMap();
  int _cacheBytes = 0;

  int _requestToken = 0;
  http.Client? _activeClient;
  Timer? _elapsedTimer;
  Timer? _pasteResetTimer;
  Timer? _saveResetTimer;
  Timer? _noticeTimer;

  ThemeMode _themeMode = ThemeMode.system;
  QualityPreset _quality = QualityPreset.original;
  ConversionStage _stage = ConversionStage.idle;
  bool _isUpdatingPreview = false;
  int _elapsedSeconds = 0;

  String? _inputError;
  String? _pasteHint;
  bool _pasteConfirmed = false;
  bool _sharedFromX = false;

  ResolvedTweet? _resolvedTweet;
  int _selectedItemIndex = -1;
  ConvertedGif? _currentGif;
  bool _largeFileDismissed = false;

  PulseError? _error;
  TweetMediaItem? _tooLongFallbackItem;

  bool _isSavingGif = false;
  bool _saveConfirmed = false;
  bool _isSavingMp4 = false;
  bool _isSharingGif = false;
  String? _actionNotice;
  bool _actionNoticeIsError = false;
  bool _serverUpdatedNotice = false;

  String? _lastSubmittedUrl;

  ThemeMode get themeMode => _themeMode;
  QualityPreset get quality => _quality;
  ConversionStage get stage => _stage;
  bool get isBusy =>
      _stage == ConversionStage.findingPost ||
      _stage == ConversionStage.converting ||
      _isUpdatingPreview;
  bool get isInitialBusy =>
      _stage == ConversionStage.findingPost ||
      _stage == ConversionStage.converting;
  bool get isUpdatingPreview => _isUpdatingPreview;
  int get elapsedSeconds => _elapsedSeconds;

  String? get inputError => _inputError;
  String? get pasteHint => _pasteHint;
  bool get pasteConfirmed => _pasteConfirmed;
  bool get sharedFromX => _sharedFromX;

  ResolvedTweet? get resolvedTweet => _resolvedTweet;
  int get selectedItemIndex => _selectedItemIndex;
  ConvertedGif? get currentGif => _currentGif;
  bool get largeFileDismissed => _largeFileDismissed;

  TweetMediaItem? get activeItem {
    final tweet = _resolvedTweet;
    if (tweet == null ||
        _selectedItemIndex < 0 ||
        _selectedItemIndex >= tweet.items.length) {
      return null;
    }
    return tweet.items[_selectedItemIndex];
  }

  bool get showLargeFileNudge {
    final gif = _currentGif;
    return gif != null &&
        gif.quality == QualityPreset.original &&
        gif.byteLength > largeFileWarningBytes &&
        !_largeFileDismissed;
  }

  PulseError? get error => _error;
  TweetMediaItem? get tooLongFallbackItem => _tooLongFallbackItem;

  bool get isSavingGif => _isSavingGif;
  bool get saveConfirmed => _saveConfirmed;
  bool get isSavingMp4 => _isSavingMp4;
  bool get isSharingGif => _isSharingGif;
  String? get actionNotice => _actionNotice;
  bool get actionNoticeIsError => _actionNoticeIsError;
  bool get serverUpdatedNotice => _serverUpdatedNotice;
  bool get hasInputText => textController.text.isNotEmpty;

  String get saveConfirmedLabel =>
      platform.supportsNativeShare ? 'Saved to Downloads' : 'GIF saved';

  Future<void> initialize() async {
    if (platform.supportsServerSettings) {
      final savedUrl = await platform.getServerUrl();
      if (savedUrl != null && savedUrl.trim().isNotEmpty) {
        apiClient.setOverrideBaseUrl(savedUrl);
        notifyListeners();
      }
    }

    if (platform.supportsNativeShare) {
      platform.listenSharedText(_handleIncomingSharedText);
      final initialText = await platform.getInitialSharedText();
      if (initialText != null && initialText.trim().isNotEmpty) {
        _handleIncomingSharedText(initialText);
      }
    }
  }

  void _handleIncomingSharedText(String sharedText) {
    final trimmed = sharedText.trim();
    if (trimmed.isEmpty) return;
    _sharedFromX = true;
    _error = null;
    _inputError = null;
    _pasteHint = null;
    textController.text = trimmed;
    textController.selection = TextSelection.collapsed(offset: trimmed.length);
    submit(trimmed, true);
  }

  void _onTextChanged() {
    if (_inputError != null && textController.text.trim().isNotEmpty) {
      _inputError = null;
    }
    notifyListeners();
  }

  void toggleTheme(Brightness currentBrightness) {
    final next = currentBrightness == Brightness.dark
        ? ThemeMode.light
        : ThemeMode.dark;
    _themeMode = next;
    themeModeNotifier.value = next;
  }

  Future<void> pasteFromClipboard() async {
    HapticFeedback.lightImpact();
    _pasteHint = null;
    try {
      final data = await Clipboard.getData(Clipboard.kTextPlain);
      final text = data?.text?.trim() ?? '';
      if (text.isEmpty) {
        _pasteHint = kIsWeb
            ? 'Press Ctrl+V (or Cmd+V) to paste your link.'
            : 'Copy an X post link first, then tap Paste.';
        notifyListeners();
        return;
      }
      textController.text = text;
      textController.selection = TextSelection.collapsed(offset: text.length);
      _inputError = null;
      _sharedFromX = false;
      _pasteConfirmed = true;
      _pasteResetTimer?.cancel();
      _pasteResetTimer = Timer(const Duration(milliseconds: 1200), () {
        _pasteConfirmed = false;
        notifyListeners();
      });
      notifyListeners();
    } catch (_) {
      _pasteHint = 'Press Ctrl+V (or Cmd+V) to paste your link.';
      notifyListeners();
    }
  }

  void tryExamplePost() {
    _sharedFromX = false;
    _pasteHint = null;
    _inputError = null;
    textController.text = kExamplePostUrl;
    textController.selection = TextSelection.collapsed(
      offset: kExamplePostUrl.length,
    );
    submit(kExamplePostUrl);
  }

  void clearAll({bool refocus = true}) {
    _cancelActiveRequest();
    _stopElapsedTimer();
    _saveResetTimer?.cancel();
    _noticeTimer?.cancel();

    textController.clear();
    _stage = ConversionStage.idle;
    _isUpdatingPreview = false;
    _inputError = null;
    _pasteHint = null;
    _sharedFromX = false;
    _resolvedTweet = null;
    _selectedItemIndex = -1;
    _currentGif = null;
    _largeFileDismissed = false;
    _error = null;
    _tooLongFallbackItem = null;
    _saveConfirmed = false;
    _actionNotice = null;
    _actionNoticeIsError = false;
    _lastSubmittedUrl = null;
    notifyListeners();

    if (refocus) {
      inputFocusNode.requestFocus();
    }
  }

  void dismissLargeFileNudge() {
    _largeFileDismissed = true;
    notifyListeners();
  }

  void dismissActionNotice() {
    _actionNotice = null;
    _actionNoticeIsError = false;
    notifyListeners();
  }

  void _cancelActiveRequest() {
    _requestToken += 1;
    _activeClient?.close();
    _activeClient = null;
  }

  void _startElapsedTimer() {
    _stopElapsedTimer();
    _elapsedSeconds = 0;
    _elapsedTimer = Timer.periodic(const Duration(seconds: 1), (_) {
      _elapsedSeconds += 1;
      notifyListeners();
    });
  }

  void _stopElapsedTimer() {
    _elapsedTimer?.cancel();
    _elapsedTimer = null;
    _elapsedSeconds = 0;
  }

  String _cacheKey(ResolvedTweet tweet, int itemIndex, QualityPreset quality) {
    final id = tweet.sourceTweetId.isNotEmpty
        ? tweet.sourceTweetId
        : tweet.tweetId;
    return '$id:$itemIndex:${quality.name}';
  }

  void _putCache(String key, ConvertedGif gif) {
    if (_cache.containsKey(key)) {
      _cacheBytes -= _cache.remove(key)!.byteLength;
    }
    if (gif.byteLength > _maxCacheBytes) return;

    while (_cache.isNotEmpty &&
        (_cache.length >= _maxCacheEntries ||
            _cacheBytes + gif.byteLength > _maxCacheBytes)) {
      final oldestKey = _cache.keys.first;
      final removed = _cache.remove(oldestKey);
      if (removed != null) _cacheBytes -= removed.byteLength;
    }
    _cache[key] = gif;
    _cacheBytes += gif.byteLength;
  }

  ConvertedGif? _getCache(String key) {
    final hit = _cache.remove(key);
    if (hit == null) return null;
    _cache[key] = hit; // Promote LRU
    return hit;
  }

  Future<void> setQuality(QualityPreset nextQuality) async {
    if (_quality == nextQuality) return;
    HapticFeedback.lightImpact();
    _quality = nextQuality;
    _largeFileDismissed = false;
    notifyListeners();

    final tweet = _resolvedTweet;
    final item = activeItem;
    if (tweet != null && item != null && !item.tooLong) {
      await _convertItem(tweet, item, nextQuality, keepExistingPreview: true);
    }
  }

  Future<void> selectItem(int index) async {
    final tweet = _resolvedTweet;
    if (tweet == null || index < 0 || index >= tweet.items.length) return;
    final item = tweet.items[index];
    if (item.tooLong || index == _selectedItemIndex) return;

    HapticFeedback.selectionClick();
    _selectedItemIndex = index;
    _largeFileDismissed = false;
    _error = null;
    _saveConfirmed = false;
    notifyListeners();

    await _convertItem(tweet, item, _quality, keepExistingPreview: true);
  }

  Future<void> retryLast() async {
    final last = _lastSubmittedUrl ?? textController.text;
    await submit(last);
  }

  void _dismissInputBeforeSubmit() {
    final value = textController.value;
    if (value.composing.isValid && !value.composing.isCollapsed) {
      textController.value = TextEditingValue(
        text: textController.text,
        selection: TextSelection.collapsed(offset: textController.text.length),
      );
    }
    inputFocusNode.unfocus();
    FocusManager.instance.primaryFocus?.unfocus();
    try {
      SystemChannels.textInput
          .invokeMethod<void>('TextInput.hide')
          .catchError((_) {});
    } catch (_) {}
  }

  Future<void> submit([String? rawOverride, bool fromShare = false]) async {
    final raw = (rawOverride ?? textController.text)
        .replaceAll(_zeroWidthRe, '')
        .trim();
    _lastSubmittedUrl = raw;
    _pasteHint = null;
    _actionNotice = null;
    _saveConfirmed = false;
    _serverUpdatedNotice = false;
    if (!fromShare) {
      _sharedFromX = false;
    }

    final parsed = parseTweetInput(raw);
    if (!parsed.isOk) {
      _cancelActiveRequest();
      _stopElapsedTimer();
      _stage = ConversionStage.idle;
      _isUpdatingPreview = false;
      _resolvedTweet = null;
      _currentGif = null;
      _tooLongFallbackItem = null;
      if (parsed.errorCode == 'EMPTY_INPUT') {
        _inputError = 'Paste an X post link to get started.';
        _error = null;
        inputFocusNode.requestFocus();
      } else {
        _inputError = "That doesn't look like an X post link.";
        _error = mapCodeToPulseError('INVALID_URL');
        _dismissInputBeforeSubmit();
      }
      notifyListeners();
      return;
    }

    _dismissInputBeforeSubmit();
    _inputError = null;
    _error = null;
    _tooLongFallbackItem = null;
    _resolvedTweet = null;
    _currentGif = null;
    _selectedItemIndex = -1;
    _largeFileDismissed = false;

    _cancelActiveRequest();
    final token = _requestToken;
    final client = _clientFactory();
    _activeClient = client;

    _stage = ConversionStage.findingPost;
    _isUpdatingPreview = false;
    _startElapsedTimer();
    notifyListeners();

    try {
      final tweet = await apiClient.resolveTweet(raw, client: client);
      if (token != _requestToken) return;

      _resolvedTweet = tweet;

      if (tweet.items.isEmpty) {
        _stopElapsedTimer();
        _stage = ConversionStage.idle;
        _error = mapCodeToPulseError('NO_ANIMATED_MEDIA');
        notifyListeners();
        return;
      }

      if (tweet.allTooLong || tweet.defaultSelectedIndex < 0) {
        _stopElapsedTimer();
        _stage = ConversionStage.idle;
        final first = tweet.items.first;
        _tooLongFallbackItem = first;
        if (first.type == MediaType.gif) {
          _error = const PulseError(
            code: 'GIF_TOO_LONG',
            headline: 'This GIF is a bit too long',
            message: 'PulseGIF converts GIFs up to 20 seconds so files stay quick and easy to share.',
          );
        } else {
          _error = const PulseError(
            code: 'VIDEO_TOO_LONG',
            headline: 'This video clip is over 15 seconds',
            message: 'To keep GIFs crisp and shareable, video clips are limited to 15 seconds. You can still grab the original video below.',
          );
        }
        notifyListeners();
        return;
      }

      _selectedItemIndex = tweet.defaultSelectedIndex;
      final selectedItem = tweet.items[_selectedItemIndex];
      await _convertItemWithToken(
        tweet: tweet,
        item: selectedItem,
        quality: _quality,
        token: token,
        client: client,
        keepExistingPreview: false,
      );
    } on PulseError catch (err) {
      if (token != _requestToken) return;
      _stopElapsedTimer();
      _stage = ConversionStage.idle;
      _error = err;
      notifyListeners();
    } catch (_) {
      if (token != _requestToken) return;
      _stopElapsedTimer();
      _stage = ConversionStage.idle;
      _error = mapCodeToPulseError(
        'CONNECTION_ERROR',
        isCustomServer: apiClient.isUsingCustomServer,
      );
      notifyListeners();
    } finally {
      if (identical(_activeClient, client)) {
        _activeClient = null;
      }
      client.close();
    }
  }

  Future<void> _convertItem(
    ResolvedTweet tweet,
    TweetMediaItem item,
    QualityPreset quality, {
    required bool keepExistingPreview,
  }) async {
    _cancelActiveRequest();
    final token = _requestToken;

    // Check session cache BEFORE allocating an http.Client
    final key = _cacheKey(tweet, item.index, quality);
    final cached = _getCache(key);
    if (cached != null) {
      _stopElapsedTimer();
      _currentGif = cached;
      _stage = ConversionStage.idle;
      _isUpdatingPreview = false;
      _error = null;
      _saveConfirmed = false;
      HapticFeedback.mediumImpact();
      notifyListeners();
      return;
    }

    final client = _clientFactory();
    _activeClient = client;

    try {
      await _convertItemWithToken(
        tweet: tweet,
        item: item,
        quality: quality,
        token: token,
        client: client,
        keepExistingPreview: keepExistingPreview,
      );
    } finally {
      if (identical(_activeClient, client)) {
        _activeClient = null;
      }
      client.close();
    }
  }

  Future<void> _convertItemWithToken({
    required ResolvedTweet tweet,
    required TweetMediaItem item,
    required QualityPreset quality,
    required int token,
    required http.Client client,
    required bool keepExistingPreview,
  }) async {
    final key = _cacheKey(tweet, item.index, quality);
    final cached = _getCache(key);
    if (cached != null) {
      _stopElapsedTimer();
      _currentGif = cached;
      _stage = ConversionStage.idle;
      _isUpdatingPreview = false;
      _error = null;
      _saveConfirmed = false;
      HapticFeedback.mediumImpact();
      notifyListeners();
      return;
    }

    _error = null;
    _saveConfirmed = false;
    if (keepExistingPreview && _currentGif != null) {
      _isUpdatingPreview = true;
    } else {
      _stage = ConversionStage.converting;
    }
    notifyListeners();

    try {
      final gif = await apiClient.convertGif(
        tweet: tweet,
        item: item,
        quality: quality,
        client: client,
      );
      if (token != _requestToken) return;

      _putCache(key, gif);

      if (!keepExistingPreview) {
        _stage = ConversionStage.ready;
        _stopElapsedTimer();
        notifyListeners();
        await Future<void>.delayed(const Duration(milliseconds: 220));
        if (token != _requestToken) return;
      }

      _currentGif = gif;
      _stage = ConversionStage.idle;
      _isUpdatingPreview = false;
      _stopElapsedTimer();
      HapticFeedback.mediumImpact();
      notifyListeners();
    } on PulseError catch (err) {
      if (token != _requestToken) return;
      _stopElapsedTimer();
      _stage = ConversionStage.idle;
      _isUpdatingPreview = false;
      _error = err;
      notifyListeners();
    } catch (_) {
      if (token != _requestToken) return;
      _stopElapsedTimer();
      _stage = ConversionStage.idle;
      _isUpdatingPreview = false;
      _error = mapCodeToPulseError(
        'CONNECTION_ERROR',
        isCustomServer: apiClient.isUsingCustomServer,
      );
      notifyListeners();
    }
  }

  void _showActionNotice(String message, {bool isError = false}) {
    _noticeTimer?.cancel();
    _actionNotice = message;
    _actionNoticeIsError = isError;
    notifyListeners();
    _noticeTimer = Timer(const Duration(seconds: 3), () {
      _actionNotice = null;
      _actionNoticeIsError = false;
      notifyListeners();
    });
  }

  Future<void> saveGif() async {
    final gif = _currentGif;
    if (gif == null || _isSavingGif) return;

    _isSavingGif = true;
    notifyListeners();
    try {
      await platform.saveGif(gif.bytes, gif.filename);
      HapticFeedback.mediumImpact();
      _saveConfirmed = true;
      _saveResetTimer?.cancel();
      _saveResetTimer = Timer(const Duration(milliseconds: 1800), () {
        _saveConfirmed = false;
        notifyListeners();
      });
      _showActionNotice(saveConfirmedLabel);
    } catch (_) {
      _showActionNotice(
        platform.supportsNativeShare
            ? "Couldn't save to Downloads. Free up a little space and try again, or use Share GIF."
            : "Couldn't download this GIF right now. Please try again.",
        isError: true,
      );
    } finally {
      _isSavingGif = false;
      notifyListeners();
    }
  }

  Future<void> shareGif() async {
    final gif = _currentGif;
    if (gif == null || _isSharingGif || !platform.supportsNativeShare) return;

    _isSharingGif = true;
    notifyListeners();
    try {
      await platform.shareGif(gif.bytes, gif.filename);
    } catch (_) {
      _showActionNotice(
        "Couldn't open the share menu. Try saving the GIF instead.",
        isError: true,
      );
    } finally {
      _isSharingGif = false;
      notifyListeners();
    }
  }

  Future<void> downloadRawMp4([TweetMediaItem? explicitItem]) async {
    final tweet = _resolvedTweet;
    final item = explicitItem ?? activeItem ?? _tooLongFallbackItem;
    if (tweet == null || item == null || _isSavingMp4) return;

    _isSavingMp4 = true;
    notifyListeners();
    try {
      final filename = buildDownloadFilename(
        authorHandle: tweet.author.handle,
        tweetId: tweet.sourceTweetId.isNotEmpty
            ? tweet.sourceTweetId
            : tweet.tweetId,
        index: item.index,
        total: tweet.items.length,
        format: 'mp4',
      );
      final proxyUrl = apiClient.buildMp4DownloadUrl(tweet, item);
      if (platform.supportsNativeShare) {
        final allowedHost = Uri.tryParse(apiClient.activeBaseUrl)?.host;
        await platform.saveMp4(
          url: proxyUrl,
          filename: filename,
          allowedServerHost: allowedHost,
        );
        _showActionNotice('MP4 saved to Downloads');
      } else {
        await platform.saveMp4(url: proxyUrl, filename: filename);
        _showActionNotice('MP4 download started');
      }
    } catch (_) {
      _showActionNotice(
        "Couldn't save the original video right now. Please try again.",
        isError: true,
      );
    } finally {
      _isSavingMp4 = false;
      notifyListeners();
    }
  }

  Future<void> saveServerUrl(String? rawUrl) async {
    if (!platform.supportsServerSettings) return;
    if (rawUrl == null || rawUrl.trim().isEmpty) {
      await platform.setServerUrl(null);
      apiClient.setOverrideBaseUrl(null);
    } else {
      final normalized = normalizeAndValidateServerUrl(rawUrl);
      if (normalized == null) return;
      await platform.setServerUrl(normalized);
      apiClient.setOverrideBaseUrl(normalized);
    }
    _error = null;
    _serverUpdatedNotice = true;
    notifyListeners();
    _showActionNotice('Address updated');
  }

  Future<void> resetServerUrl() async {
    await saveServerUrl(null);
  }

  @override
  void dispose() {
    _cancelActiveRequest();
    _stopElapsedTimer();
    _pasteResetTimer?.cancel();
    _saveResetTimer?.cancel();
    _noticeTimer?.cancel();
    textController.removeListener(_onTextChanged);
    textController.dispose();
    inputFocusNode.dispose();
    themeModeNotifier.dispose();
    super.dispose();
  }
}
