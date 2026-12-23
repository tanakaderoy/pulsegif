import 'package:material_ui/material_ui.dart';

import '../models/tweet_media.dart';
import '../theme/app_theme.dart';
import 'inline_alert_banner.dart';
import 'media_thumbnail_strip.dart';
import 'stage_progress_rail.dart';

class ResultPreviewCard extends StatelessWidget {
  const ResultPreviewCard({
    super.key,
    required this.tweet,
    required this.activeItem,
    required this.gif,
    required this.isNarrow,
    required this.isUpdatingPreview,
    required this.showNativeShare,
    required this.isSavingGif,
    required this.saveConfirmed,
    required this.saveConfirmedLabel,
    required this.isSavingMp4,
    required this.isSharingGif,
    required this.showLargeFileNudge,
    required this.onSelectItem,
    required this.onSaveGif,
    required this.onShareGif,
    required this.onDownloadRawMp4,
    required this.onConvertAnother,
    required this.onUseCompact,
    required this.onDismissLargeFile,
  });

  final ResolvedTweet tweet;
  final TweetMediaItem activeItem;
  final ConvertedGif gif;
  final bool isNarrow;
  final bool isUpdatingPreview;
  final bool showNativeShare;
  final bool isSavingGif;
  final bool saveConfirmed;
  final String saveConfirmedLabel;
  final bool isSavingMp4;
  final bool isSharingGif;
  final bool showLargeFileNudge;
  final ValueChanged<int> onSelectItem;
  final VoidCallback onSaveGif;
  final VoidCallback onShareGif;
  final VoidCallback onDownloadRawMp4;
  final VoidCallback onConvertAnother;
  final VoidCallback onUseCompact;
  final VoidCallback onDismissLargeFile;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final stageMaxHeight = isNarrow ? 360.0 : 440.0;
    final typeChipLabel = activeItem.type == MediaType.gif
        ? 'GIF'
        : 'VIDEO → GIF';
    final durationText = formatDurationDecimal(activeItem.durationSec);
    final metaParts = [
      '${gif.width}×${gif.height}',
      formatBytes(gif.byteLength),
      if (durationText.isNotEmpty) durationText,
    ];

    final previewAlt =
        'Animated GIF preview by @${tweet.author.handle}, ${gif.width} by ${gif.height} pixels';

    return Container(
      width: double.infinity,
      padding: EdgeInsets.all(isNarrow ? AppSpacing.s16 : AppSpacing.s20),
      decoration: BoxDecoration(
        color: c.surface,
        borderRadius: AppRadius.card,
        border: Border.all(color: c.borderHairline),
        boxShadow: isDark ? null : AppShadows.cardLight,
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (tweet.isQuotedFallback) ...[
            InlineAlertBanner(
              variant: AlertVariant.info,
              compact: true,
              message: 'Showing animated media from the quoted post.',
            ),
            const SizedBox(height: AppSpacing.s12),
          ],
          if (tweet.hasSkippedPhotos) ...[
            Text(
              'Still photos were skipped — showing the animated media from this post.',
              style: AppTypography.caption(c, color: c.inkMuted),
            ),
            const SizedBox(height: AppSpacing.s8),
          ],
          if (isUpdatingPreview) ...[
            const InlineUpdateHairline(label: 'Updating preview…'),
            const SizedBox(height: AppSpacing.s12),
          ],
          // Level 2 Media Stage Well (strictly zero overlays over GIF surface)
          ClipRRect(
            borderRadius: AppRadius.stage,
            child: Container(
              width: double.infinity,
              constraints: BoxConstraints(
                minHeight: 180,
                maxHeight: stageMaxHeight,
              ),
              decoration: BoxDecoration(
                color: c.surfaceSunken,
                borderRadius: AppRadius.stage,
                border: Border.all(color: c.borderHairline),
              ),
              child: CustomPaint(
                painter: _CheckerboardPainter(
                  lightColor: c.surfaceSunken,
                  darkColor: c.surfaceChecker,
                ),
                child: Padding(
                  padding: const EdgeInsets.all(AppSpacing.s8),
                  child: Center(
                    child: Semantics(
                      image: true,
                      label: previewAlt,
                      child: Image.memory(
                        gif.bytes,
                        fit: BoxFit.contain,
                        gaplessPlayback: true,
                        filterQuality: FilterQuality.medium,
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ),
          if (tweet.items.length > 1) ...[
            const SizedBox(height: AppSpacing.s12),
            MediaThumbnailStrip(
              items: tweet.items,
              selectedIndex: activeItem.index,
              onSelect: onSelectItem,
            ),
          ],
          if (showLargeFileNudge) ...[
            const SizedBox(height: AppSpacing.s12),
            InlineAlertBanner(
              variant: AlertVariant.warning,
              compact: true,
              message:
                  'Large GIF (${formatBytes(gif.byteLength)}) — try Compact for a smaller size.',
              onDismiss: onDismissLargeFile,
              actions: [
                InlineAlertAction(
                  label: 'Use Compact',
                  isPrimary: true,
                  onPressed: onUseCompact,
                ),
              ],
            ),
          ],
          const SizedBox(height: AppSpacing.s16),
          // Borderless Metadata Row
          Wrap(
            alignment: WrapAlignment.spaceBetween,
            crossAxisAlignment: WrapCrossAlignment.center,
            spacing: AppSpacing.s12,
            runSpacing: AppSpacing.s8,
            children: [
              Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Flexible(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(
                          tweet.author.name,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: AppTypography.labelControl(
                            c,
                            weight: FontWeight.w600,
                            color: c.inkPrimary,
                          ),
                        ),
                        Text(
                          '@${tweet.author.handle}',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: AppTypography.caption(c, color: c.inkMuted),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: AppSpacing.s8),
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 6,
                      vertical: 4,
                    ),
                    decoration: BoxDecoration(
                      color: c.surfaceSunken,
                      borderRadius: AppRadius.tag,
                      border: Border.all(color: c.borderHairline),
                    ),
                    child: Text(
                      typeChipLabel,
                      style: AppTypography.microTag(c, color: c.inkSecondary),
                    ),
                  ),
                ],
              ),
              Text(
                metaParts.join(' · '),
                style: AppTypography.metaMono(c, color: c.inkSecondary),
              ),
            ],
          ),
          if (activeItem.type == MediaType.video) ...[
            const SizedBox(height: AppSpacing.s4),
            Text(
              'Saved silently as a looping GIF',
              style: AppTypography.caption(c, color: c.inkMuted),
            ),
          ],
          const SizedBox(height: AppSpacing.s16),
          Divider(color: c.borderHairline, height: 1, thickness: 1),
          const SizedBox(height: AppSpacing.s16),
          // Borderless Action Row
          _buildActions(context, c),
        ],
      ),
    );
  }

  Widget _buildActions(BuildContext context, PulseColors c) {
    final saveButton = _PrimarySaveButton(
      label: saveConfirmed ? saveConfirmedLabel : 'Save GIF',
      icon: saveConfirmed ? Icons.check_rounded : Icons.download_rounded,
      confirmed: saveConfirmed,
      busy: isSavingGif,
      onPressed: onSaveGif,
    );

    final shareButton = showNativeShare
        ? _SecondaryShareButton(busy: isSharingGif, onPressed: onShareGif)
        : null;

    final secondaryLinks = Wrap(
      spacing: AppSpacing.s16,
      runSpacing: AppSpacing.s8,
      crossAxisAlignment: WrapCrossAlignment.center,
      children: [
        _InlineLinkButton(
          label: isSavingMp4 ? 'Saving MP4…' : 'Raw MP4',
          color: c.inkSecondary,
          hoverColor: c.inkPrimary,
          onPressed: isSavingMp4 ? null : onDownloadRawMp4,
        ),
        _InlineLinkButton(
          label: 'Convert another',
          color: c.accentText,
          hoverColor: c.accentText,
          underlineOnHover: true,
          onPressed: onConvertAnother,
        ),
      ],
    );

    if (isNarrow) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (shareButton != null)
            Row(
              children: [
                Expanded(child: saveButton),
                const SizedBox(width: AppSpacing.s8),
                Expanded(child: shareButton),
              ],
            )
          else
            saveButton,
          const SizedBox(height: AppSpacing.s12),
          Center(child: secondaryLinks),
        ],
      );
    }

    return Row(
      children: [
        saveButton,
        if (shareButton != null) ...[
          const SizedBox(width: AppSpacing.s8),
          shareButton,
        ],
        const Spacer(),
        secondaryLinks,
      ],
    );
  }
}

class _PrimarySaveButton extends StatefulWidget {
  const _PrimarySaveButton({
    required this.label,
    required this.icon,
    required this.confirmed,
    required this.busy,
    required this.onPressed,
  });

  final String label;
  final IconData icon;
  final bool confirmed;
  final bool busy;
  final VoidCallback onPressed;

  @override
  State<_PrimarySaveButton> createState() => _PrimarySaveButtonState();
}

class _PrimarySaveButtonState extends State<_PrimarySaveButton> {
  bool _hovered = false;
  bool _pressed = false;
  bool _focused = false;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final bg = widget.confirmed
        ? c.success
        : (_pressed
              ? c.accentPressed
              : (_hovered ? c.accentHover : c.accentPrimary));
    final fg = widget.confirmed
        ? (Theme.of(context).brightness == Brightness.dark
              ? c.canvas
              : c.surface)
        : c.inkInverse;

    return Semantics(
      button: true,
      enabled: !widget.busy,
      label: widget.label,
      child: FocusableActionDetector(
        enabled: !widget.busy,
        mouseCursor: widget.busy
            ? SystemMouseCursors.basic
            : SystemMouseCursors.click,
        onShowHoverHighlight: (h) => setState(() {
          _hovered = h;
          if (!h) _pressed = false;
        }),
        onShowFocusHighlight: (f) => setState(() => _focused = f),
        actions: {
          ActivateIntent: CallbackAction<ActivateIntent>(
            onInvoke: (_) {
              if (!widget.busy) widget.onPressed();
              return null;
            },
          ),
        },
        child: GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTapDown: widget.busy
              ? null
              : (_) => setState(() => _pressed = true),
          onTapUp: widget.busy ? null : (_) => setState(() => _pressed = false),
          onTapCancel: () => setState(() => _pressed = false),
          onTap: widget.busy ? null : widget.onPressed,
          child: AnimatedScale(
            scale: _pressed ? 0.985 : 1.0,
            duration: AppDurations.press,
            curve: AppDurations.standard,
            child: AnimatedContainer(
              duration: AppDurations.hover,
              curve: Curves.easeOut,
              height: 48,
              padding: const EdgeInsets.symmetric(horizontal: 20),
              decoration: BoxDecoration(
                color: bg,
                borderRadius: AppRadius.control,
                border: _focused
                    ? Border.all(color: c.inkPrimary, width: 2)
                    : null,
              ),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  if (widget.busy)
                    SizedBox(
                      width: 15,
                      height: 15,
                      child: CircularProgressIndicator(
                        strokeWidth: 1.8,
                        color: fg,
                      ),
                    )
                  else
                    Icon(widget.icon, size: 17, color: fg),
                  const SizedBox(width: AppSpacing.s8),
                  Flexible(
                    child: Text(
                      widget.label,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: AppTypography.labelButton(c, color: fg),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _SecondaryShareButton extends StatefulWidget {
  const _SecondaryShareButton({required this.busy, required this.onPressed});

  final bool busy;
  final VoidCallback onPressed;

  @override
  State<_SecondaryShareButton> createState() => _SecondaryShareButtonState();
}

class _SecondaryShareButtonState extends State<_SecondaryShareButton> {
  bool _hovered = false;
  bool _focused = false;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Semantics(
      button: true,
      enabled: !widget.busy,
      label: 'Share GIF',
      child: FocusableActionDetector(
        enabled: !widget.busy,
        mouseCursor: widget.busy
            ? SystemMouseCursors.basic
            : SystemMouseCursors.click,
        onShowHoverHighlight: (h) => setState(() => _hovered = h),
        onShowFocusHighlight: (f) => setState(() => _focused = f),
        actions: {
          ActivateIntent: CallbackAction<ActivateIntent>(
            onInvoke: (_) {
              if (!widget.busy) widget.onPressed();
              return null;
            },
          ),
        },
        child: GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTap: widget.busy ? null : widget.onPressed,
          child: AnimatedContainer(
            duration: AppDurations.hover,
            height: 48,
            padding: const EdgeInsets.symmetric(horizontal: 18),
            decoration: BoxDecoration(
              color: _hovered ? c.surfaceSunken : c.surface,
              borderRadius: AppRadius.control,
              border: Border.all(
                color: _focused ? c.inkPrimary : c.borderStrong,
                width: _focused ? 2 : 1,
              ),
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Icon(Icons.ios_share_rounded, size: 17, color: c.inkPrimary),
                const SizedBox(width: AppSpacing.s8),
                Text(
                  'Share GIF',
                  style: AppTypography.labelButton(c, color: c.inkPrimary),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _InlineLinkButton extends StatefulWidget {
  const _InlineLinkButton({
    required this.label,
    required this.color,
    required this.hoverColor,
    required this.onPressed,
    this.underlineOnHover = false,
  });

  final String label;
  final Color color;
  final Color hoverColor;
  final VoidCallback? onPressed;
  final bool underlineOnHover;

  @override
  State<_InlineLinkButton> createState() => _InlineLinkButtonState();
}

class _InlineLinkButtonState extends State<_InlineLinkButton> {
  bool _hovered = false;
  bool _focused = false;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final enabled = widget.onPressed != null;
    final effectiveColor = enabled
        ? (_hovered || _focused ? widget.hoverColor : widget.color)
        : c.inkMuted;

    return Semantics(
      button: enabled,
      enabled: enabled,
      label: widget.label,
      child: FocusableActionDetector(
        enabled: enabled,
        mouseCursor: enabled
            ? SystemMouseCursors.click
            : SystemMouseCursors.basic,
        onShowHoverHighlight: (h) => setState(() => _hovered = h),
        onShowFocusHighlight: (f) => setState(() => _focused = f),
        actions: {
          ActivateIntent: CallbackAction<ActivateIntent>(
            onInvoke: (_) {
              if (enabled) widget.onPressed?.call();
              return null;
            },
          ),
        },
        child: GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTap: widget.onPressed,
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 44, minWidth: 44),
            child: DecoratedBox(
              decoration: BoxDecoration(
                borderRadius: AppRadius.tag,
                border: _focused
                    ? Border.all(color: c.inkPrimary, width: 2)
                    : null,
              ),
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 4),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    Text(
                      widget.label,
                      style:
                          AppTypography.labelControl(
                            c,
                            color: effectiveColor,
                          ).copyWith(
                            decoration:
                                widget.underlineOnHover &&
                                    (_hovered || _focused) &&
                                    enabled
                                ? TextDecoration.underline
                                : TextDecoration.none,
                            decorationColor: effectiveColor,
                          ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _CheckerboardPainter extends CustomPainter {
  _CheckerboardPainter({required this.lightColor, required this.darkColor});

  final Color lightColor;
  final Color darkColor;
  static const double _cell = 8.0;

  @override
  void paint(Canvas canvas, Size size) {
    final lightPaint = Paint()..color = lightColor;
    final darkPaint = Paint()..color = darkColor;
    canvas.drawRect(Offset.zero & size, lightPaint);

    final cols = (size.width / _cell).ceil();
    final rows = (size.height / _cell).ceil();
    for (var y = 0; y < rows; y++) {
      for (var x = (y.isOdd ? 1 : 0); x < cols; x += 2) {
        canvas.drawRect(
          Rect.fromLTWH(x * _cell, y * _cell, _cell, _cell),
          darkPaint,
        );
      }
    }
  }

  @override
  bool shouldRepaint(covariant _CheckerboardPainter oldDelegate) {
    return oldDelegate.lightColor != lightColor ||
        oldDelegate.darkColor != darkColor;
  }
}
