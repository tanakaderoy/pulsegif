import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import 'models/tweet_media.dart';
import 'pulse_controller.dart';
import 'theme/app_theme.dart';
import 'widgets/footer_steps.dart';
import 'widgets/inline_alert_banner.dart';
import 'widgets/pulse_app_bar.dart';
import 'widgets/quality_toggle.dart';
import 'widgets/result_preview_card.dart';
import 'widgets/server_settings_sheet.dart';
import 'widgets/stage_progress_rail.dart';
import 'widgets/url_input_bar.dart';

class PulseGifApp extends StatefulWidget {
  const PulseGifApp({super.key, this.controller});

  final PulseController? controller;

  @override
  State<PulseGifApp> createState() => _PulseGifAppState();
}

class _PulseGifAppState extends State<PulseGifApp> {
  late final PulseController _controller;
  late final bool _ownsController;

  @override
  void initState() {
    super.initState();
    _ownsController = widget.controller == null;
    _controller = widget.controller ?? PulseController();
    _controller.initialize();
  }

  @override
  void dispose() {
    if (_ownsController) {
      _controller.dispose();
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return ValueListenableBuilder<ThemeMode>(
      valueListenable: _controller.themeModeNotifier,
      builder: (context, themeMode, _) {
        return MaterialApp(
          title: 'PulseGIF',
          debugShowCheckedModeBanner: false,
          theme: AppTheme.light,
          darkTheme: AppTheme.dark,
          themeMode: themeMode,
          home: PulseHomePage(controller: _controller),
        );
      },
    );
  }
}

class PulseHomePage extends StatefulWidget {
  const PulseHomePage({super.key, required this.controller});

  final PulseController controller;

  @override
  State<PulseHomePage> createState() => _PulseHomePageState();
}

class _PulseHomePageState extends State<PulseHomePage> {
  final ScrollController _scrollController = ScrollController();
  bool _isScrolled = false;

  @override
  void initState() {
    super.initState();
    _scrollController.addListener(_onScroll);
    widget.controller.addListener(_scheduleScrollClamp);
  }

  @override
  void didUpdateWidget(covariant PulseHomePage oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.controller != widget.controller) {
      oldWidget.controller.removeListener(_scheduleScrollClamp);
      widget.controller.addListener(_scheduleScrollClamp);
    }
  }

  @override
  void dispose() {
    widget.controller.removeListener(_scheduleScrollClamp);
    _scrollController.removeListener(_onScroll);
    _scrollController.dispose();
    super.dispose();
  }

  void _scheduleScrollClamp() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted || !_scrollController.hasClients) return;
      final position = _scrollController.position;
      if (!position.hasContentDimensions) return;
      final maxExtent = position.maxScrollExtent < 0
          ? 0.0
          : position.maxScrollExtent;
      final offset = _scrollController.offset;
      if (offset > maxExtent) {
        _scrollController.jumpTo(maxExtent);
      } else if (offset < 0) {
        _scrollController.jumpTo(0);
      }
    });
  }

  void _onScroll() {
    final next = _scrollController.hasClients && _scrollController.offset > 8;
    if (next != _isScrolled) {
      setState(() => _isScrolled = next);
    }
  }

  void _openSettings() {
    final ctrl = widget.controller;
    showServerSettingsSheet(
      context,
      currentAddress: ctrl.apiClient.activeBaseUrl,
      defaultAddress: ctrl.apiClient.defaultBaseUrl,
      onSave: ctrl.saveServerUrl,
    );
  }

  Widget _buildErrorBanner(PulseController ctrl) {
    final err = ctrl.error!;
    final actions = <InlineAlertAction>[];
    final fallbackItem = ctrl.tooLongFallbackItem;

    if (fallbackItem != null) {
      actions.add(
        InlineAlertAction(
          label: 'Raw MP4',
          isPrimary: true,
          onPressed: () => ctrl.downloadRawMp4(fallbackItem),
        ),
      );
      actions.add(
        InlineAlertAction(label: 'Try another link', onPressed: ctrl.clearAll),
      );
    } else if (err.code == 'INVALID_URL') {
      actions.add(InlineAlertAction(label: 'Clear', onPressed: ctrl.clearAll));
      actions.add(
        InlineAlertAction(
          label: 'Try example post',
          isPrimary: true,
          onPressed: ctrl.tryExamplePost,
        ),
      );
    } else if (err.code == 'NO_ANIMATED_MEDIA') {
      actions.add(
        InlineAlertAction(
          label: 'Try example post',
          isPrimary: true,
          onPressed: ctrl.tryExamplePost,
        ),
      );
    } else if (err.code == 'CONNECTION_ERROR' &&
        ctrl.apiClient.isUsingCustomServer &&
        ctrl.platform.supportsServerSettings) {
      actions.add(
        InlineAlertAction(
          label: 'Reset to default',
          isPrimary: true,
          onPressed: () async {
            await ctrl.resetServerUrl();
            await ctrl.retryLast();
          },
        ),
      );
      actions.add(
        InlineAlertAction(label: 'Settings', onPressed: _openSettings),
      );
    } else if (err.code == 'RATE_LIMITED' ||
        err.code == 'CONNECTION_ERROR' ||
        err.code == 'CONVERSION_TIMEOUT' ||
        err.code == 'UPSTREAM_UNAVAILABLE') {
      actions.add(
        InlineAlertAction(
          label: 'Try again',
          isPrimary: true,
          onPressed: ctrl.retryLast,
        ),
      );
    } else {
      actions.add(
        InlineAlertAction(
          label: 'Try another link',
          isPrimary: true,
          onPressed: ctrl.clearAll,
        ),
      );
    }

    final variant =
        (err.code == 'NO_ANIMATED_MEDIA' || err.code == 'RATE_LIMITED')
        ? AlertVariant.warning
        : AlertVariant.error;

    return InlineAlertBanner(
      variant: variant,
      headline: err.headline,
      message: err.message,
      actions: actions,
    );
  }

  EdgeInsets _clampNonNegative(EdgeInsets insets) {
    return EdgeInsets.only(
      left: insets.left < 0 ? 0 : insets.left,
      top: insets.top < 0 ? 0 : insets.top,
      right: insets.right < 0 ? 0 : insets.right,
      bottom: insets.bottom < 0 ? 0 : insets.bottom,
    );
  }

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final brightness = Theme.of(context).brightness;
    final isDark = brightness == Brightness.dark;
    final ctrl = widget.controller;
    final mq = MediaQuery.of(context);
    final safeMq = mq.copyWith(
      viewInsets: _clampNonNegative(mq.viewInsets),
      padding: _clampNonNegative(mq.padding),
    );
    final isAndroidWeb =
        kIsWeb && defaultTargetPlatform == TargetPlatform.android;
    final extraBottomInset = isAndroidWeb
        ? safeMq.viewInsets.bottom.clamp(0.0, 600.0)
        : 0.0;

    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: AppTheme.overlayFor(brightness),
      child: CallbackShortcuts(
        bindings: {
          if (kIsWeb)
            const SingleActivator(LogicalKeyboardKey.escape): () {
              if (ctrl.hasInputText ||
                  ctrl.resolvedTweet != null ||
                  ctrl.error != null) {
                ctrl.clearAll();
              }
            },
        },
        child: Focus(
          autofocus: false,
          child: MediaQuery(
            data: safeMq,
            child: Scaffold(
              backgroundColor: c.canvas,
              resizeToAvoidBottomInset: !isAndroidWeb,
              body: SafeArea(
                child: LayoutBuilder(
                  builder: (context, constraints) {
                    final width = constraints.maxWidth;
                    final isNarrow = width < AppBreakpoints.compactNarrow;
                    final isMediumUp = width >= AppBreakpoints.medium;
                    final horizontalPad = width >= AppBreakpoints.expanded
                        ? AppSpacing.s32
                        : (isMediumUp ? AppSpacing.s24 : AppSpacing.s16);

                    return ListenableBuilder(
                      listenable: ctrl,
                      builder: (context, _) {
                        final tweet = ctrl.resolvedTweet;
                        final activeItem = ctrl.activeItem;
                        final gif = ctrl.currentGif;
                        final hasPreview =
                            tweet != null && activeItem != null && gif != null;

                        return Column(
                          children: [
                            PulseAppBar(
                              isScrolled: _isScrolled,
                              isDark: isDark,
                              isMobile: !isMediumUp,
                              showServerSettings:
                                  ctrl.platform.supportsServerSettings,
                              onToggleTheme: () => ctrl.toggleTheme(brightness),
                              onOpenSettings:
                                  ctrl.platform.supportsServerSettings
                                  ? _openSettings
                                  : null,
                            ),
                            Expanded(
                              child: SingleChildScrollView(
                                controller: _scrollController,
                                child: Center(
                                  child: ConstrainedBox(
                                    constraints: BoxConstraints(
                                      maxWidth:
                                          AppSpacing.maxContentWidth +
                                          (horizontalPad * 2),
                                    ),
                                    child: Padding(
                                      padding: EdgeInsets.fromLTRB(
                                        horizontalPad,
                                        isMediumUp
                                            ? AppSpacing.s48
                                            : AppSpacing.s32,
                                        horizontalPad,
                                        (isMediumUp
                                                ? AppSpacing.s64
                                                : AppSpacing.s40) +
                                            extraBottomInset,
                                      ),
                                      child: Column(
                                        crossAxisAlignment:
                                            CrossAxisAlignment.start,
                                        children: [
                                          // Bare Hero Headline (no pill/badge above h1!)
                                          Semantics(
                                            header: true,
                                            child: Text(
                                              'Turn X GIFs into real loops.',
                                              style: AppTypography.hero(
                                                c,
                                                isMobile: !isMediumUp,
                                              ),
                                            ),
                                          ),
                                          const SizedBox(
                                            height: AppSpacing.s12,
                                          ),
                                          ConstrainedBox(
                                            constraints: const BoxConstraints(
                                              maxWidth: 620,
                                            ),
                                            child: Text(
                                              'Paste an X post link to preview and save a true GIF — free, watermark-free, no account needed.',
                                              style: AppTypography.bodyLead(
                                                c,
                                                isMobile: !isMediumUp,
                                              ),
                                            ),
                                          ),
                                          const SizedBox(
                                            height: AppSpacing.s32,
                                          ),
                                          if (ctrl.sharedFromX) ...[
                                            const InlineAlertBanner(
                                              variant: AlertVariant.info,
                                              compact: true,
                                              message: 'Shared from X',
                                            ),
                                            const SizedBox(
                                              height: AppSpacing.s12,
                                            ),
                                          ],
                                          UrlInputBar(
                                            controller: ctrl.textController,
                                            focusNode: ctrl.inputFocusNode,
                                            isBusy: ctrl.isInitialBusy,
                                            isNarrow: isNarrow,
                                            hasText: ctrl.hasInputText,
                                            pasteConfirmed: ctrl.pasteConfirmed,
                                            isMacOs:
                                                ctrl.platform.isMacOsPlatform,
                                            inputError: ctrl.inputError,
                                            pasteHint: ctrl.pasteHint,
                                            onSubmit: ctrl.submit,
                                            onPaste: ctrl.pasteFromClipboard,
                                            onClear: ctrl.clearAll,
                                            onTryExample: ctrl.tryExamplePost,
                                          ),
                                          const SizedBox(
                                            height: AppSpacing.s16,
                                          ),
                                          QualityToggle(
                                            value: ctrl.quality,
                                            isNarrow: isNarrow,
                                            onChanged: ctrl.setQuality,
                                          ),
                                          if (ctrl.actionNotice != null) ...[
                                            const SizedBox(
                                              height: AppSpacing.s16,
                                            ),
                                            InlineAlertBanner(
                                              variant: ctrl.actionNoticeIsError
                                                  ? AlertVariant.error
                                                  : AlertVariant.success,
                                              compact: true,
                                              message: ctrl.actionNotice!,
                                              onDismiss:
                                                  ctrl.dismissActionNotice,
                                            ),
                                          ],
                                          if (ctrl.isInitialBusy ||
                                              ctrl.stage ==
                                                  ConversionStage.ready) ...[
                                            const SizedBox(
                                              height: AppSpacing.s24,
                                            ),
                                            StageProgressRail(
                                              stage: ctrl.stage,
                                              elapsedSeconds:
                                                  ctrl.elapsedSeconds,
                                              isNarrow: isNarrow,
                                            ),
                                          ] else if (ctrl.error != null) ...[
                                            const SizedBox(
                                              height: AppSpacing.s24,
                                            ),
                                            _buildErrorBanner(ctrl),
                                          ],
                                          if (hasPreview) ...[
                                            const SizedBox(
                                              height: AppSpacing.s24,
                                            ),
                                            TweenAnimationBuilder<double>(
                                              key: ValueKey(
                                                tweet.sourceTweetId,
                                              ),
                                              tween: Tween<double>(
                                                begin:
                                                    MediaQuery.disableAnimationsOf(
                                                      context,
                                                    )
                                                    ? 1.0
                                                    : 0.0,
                                                end: 1.0,
                                              ),
                                              duration:
                                                  MediaQuery.disableAnimationsOf(
                                                    context,
                                                  )
                                                  ? Duration.zero
                                                  : AppDurations.reveal,
                                              curve: AppDurations.standard,
                                              builder: (context, t, child) {
                                                return Opacity(
                                                  opacity: t,
                                                  child: Transform.translate(
                                                    offset: Offset(
                                                      0,
                                                      (1.0 - t) * 8.0,
                                                    ),
                                                    child: child,
                                                  ),
                                                );
                                              },
                                              child: ResultPreviewCard(
                                                tweet: tweet,
                                                activeItem: activeItem,
                                                gif: gif,
                                                isNarrow: isNarrow,
                                                isUpdatingPreview:
                                                    ctrl.isUpdatingPreview,
                                                showNativeShare: ctrl
                                                    .platform
                                                    .supportsNativeShare,
                                                isSavingGif: ctrl.isSavingGif,
                                                saveConfirmed:
                                                    ctrl.saveConfirmed,
                                                saveConfirmedLabel:
                                                    ctrl.saveConfirmedLabel,
                                                isSavingMp4: ctrl.isSavingMp4,
                                                isSharingGif: ctrl.isSharingGif,
                                                showLargeFileNudge:
                                                    ctrl.showLargeFileNudge,
                                                onSelectItem: ctrl.selectItem,
                                                onSaveGif: ctrl.saveGif,
                                                onShareGif: ctrl.shareGif,
                                                onDownloadRawMp4:
                                                    ctrl.downloadRawMp4,
                                                onConvertAnother: ctrl.clearAll,
                                                onUseCompact: () =>
                                                    ctrl.setQuality(
                                                      QualityPreset.compact,
                                                    ),
                                                onDismissLargeFile:
                                                    ctrl.dismissLargeFileNudge,
                                              ),
                                            ),
                                          ],
                                          SizedBox(
                                            height: isMediumUp
                                                ? AppSpacing.s64
                                                : AppSpacing.s48,
                                          ),
                                          FooterSteps(isMediumUp: isMediumUp),
                                        ],
                                      ),
                                    ),
                                  ),
                                ),
                              ),
                            ),
                          ],
                        );
                      },
                    );
                  },
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
