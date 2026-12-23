import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../models/tweet_media.dart';
import '../theme/app_theme.dart';

class MediaThumbnailStrip extends StatefulWidget {
  const MediaThumbnailStrip({
    super.key,
    required this.items,
    required this.selectedIndex,
    required this.onSelect,
  });

  final List<TweetMediaItem> items;
  final int selectedIndex;
  final ValueChanged<int> onSelect;

  @override
  State<MediaThumbnailStrip> createState() => _MediaThumbnailStripState();
}

class _MediaThumbnailStripState extends State<MediaThumbnailStrip> {
  final List<FocusNode> _focusNodes = [];

  @override
  void initState() {
    super.initState();
    _syncFocusNodes();
  }

  @override
  void didUpdateWidget(covariant MediaThumbnailStrip oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.items.length != widget.items.length) {
      _syncFocusNodes();
    }
  }

  void _syncFocusNodes() {
    while (_focusNodes.length > widget.items.length) {
      _focusNodes.removeLast().dispose();
    }
    while (_focusNodes.length < widget.items.length) {
      _focusNodes.add(FocusNode());
    }
  }

  @override
  void dispose() {
    for (final node in _focusNodes) {
      node.dispose();
    }
    super.dispose();
  }

  void _stepSelection(int delta) {
    if (widget.items.isEmpty) return;
    final start = widget.selectedIndex >= 0 ? widget.selectedIndex : 0;
    for (var offset = 1; offset <= widget.items.length; offset++) {
      final candidate = (start + (delta * offset)) % widget.items.length;
      final normalized = candidate < 0
          ? candidate + widget.items.length
          : candidate;
      if (!widget.items[normalized].tooLong) {
        _focusNodes[normalized].requestFocus();
        widget.onSelect(normalized);
        return;
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final activeDisplay = widget.selectedIndex >= 0
        ? widget.selectedIndex + 1
        : 1;

    return CallbackShortcuts(
      bindings: {
        const SingleActivator(LogicalKeyboardKey.arrowLeft): () =>
            _stepSelection(-1),
        const SingleActivator(LogicalKeyboardKey.arrowRight): () =>
            _stepSelection(1),
      },
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.center,
        children: [
          Expanded(
            child: SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: Row(
                children: [
                  for (var i = 0; i < widget.items.length; i++) ...[
                    _ThumbnailTile(
                      item: widget.items[i],
                      position: i + 1,
                      selected: i == widget.selectedIndex,
                      focusNode: _focusNodes[i],
                      onTap: widget.items[i].tooLong
                          ? null
                          : () => widget.onSelect(i),
                    ),
                    if (i < widget.items.length - 1)
                      const SizedBox(width: AppSpacing.s8),
                  ],
                ],
              ),
            ),
          ),
          const SizedBox(width: AppSpacing.s12),
          Text(
            '$activeDisplay / ${widget.items.length}',
            style: AppTypography.metaMono(c, color: c.inkMuted),
          ),
        ],
      ),
    );
  }
}

class _ThumbnailTile extends StatefulWidget {
  const _ThumbnailTile({
    required this.item,
    required this.position,
    required this.selected,
    required this.focusNode,
    required this.onTap,
  });

  final TweetMediaItem item;
  final int position;
  final bool selected;
  final FocusNode focusNode;
  final VoidCallback? onTap;

  @override
  State<_ThumbnailTile> createState() => _ThumbnailTileState();
}

class _ThumbnailTileState extends State<_ThumbnailTile> {
  bool _focused = false;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final isDisabled = widget.item.tooLong;
    final typeLabel = widget.item.type == MediaType.gif ? 'GIF' : 'Video clip';
    final semanticLabel = isDisabled
        ? 'Item ${widget.position}, $typeLabel, too long to convert'
        : 'Select item ${widget.position}, $typeLabel${widget.item.durationSec > 0 ? ', ${formatDurationShort(widget.item.durationSec)}' : ''}';

    final thumb = ClipRRect(
      borderRadius: BorderRadius.circular(6),
      child: Opacity(
        opacity: isDisabled ? 0.42 : (widget.selected ? 1.0 : 0.85),
        child: ColoredBox(
          color: c.surfaceSunken,
          child:
              widget.item.thumbnailUrl != null &&
                  widget.item.thumbnailUrl!.isNotEmpty
              ? Image.network(
                  widget.item.thumbnailUrl!,
                  width: 56,
                  height: 56,
                  fit: BoxFit.cover,
                  errorBuilder: (_, _, _) => Center(
                    child: Icon(
                      widget.item.type == MediaType.gif
                          ? Icons.gif_box_outlined
                          : Icons.videocam_outlined,
                      size: 20,
                      color: c.inkMuted,
                    ),
                  ),
                )
              : Center(
                  child: Icon(
                    widget.item.type == MediaType.gif
                        ? Icons.gif_box_outlined
                        : Icons.videocam_outlined,
                    size: 20,
                    color: c.inkMuted,
                  ),
                ),
        ),
      ),
    );

    final tileBorderColor = _focused
        ? c.inkPrimary
        : (widget.selected
              ? c.accentPrimary
              : (isDisabled ? c.warningBorder : c.borderHairline));
    final tileBorderWidth = (_focused || widget.selected) ? 2.0 : 1.0;

    return Semantics(
      button: !isDisabled,
      selected: widget.selected,
      enabled: !isDisabled,
      label: semanticLabel,
      child: Tooltip(
        message: isDisabled
            ? 'Too long'
            : (widget.item.durationSec > 0
                  ? '$typeLabel · ${formatDurationShort(widget.item.durationSec)}'
                  : typeLabel),
        child: FocusableActionDetector(
          enabled: !isDisabled,
          focusNode: widget.focusNode,
          mouseCursor: isDisabled
              ? SystemMouseCursors.forbidden
              : SystemMouseCursors.click,
          onShowFocusHighlight: (f) => setState(() => _focused = f),
          actions: {
            ActivateIntent: CallbackAction<ActivateIntent>(
              onInvoke: (_) {
                widget.onTap?.call();
                return null;
              },
            ),
          },
          child: GestureDetector(
            behavior: HitTestBehavior.opaque,
            onTap: widget.onTap,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                AnimatedContainer(
                  duration: AppDurations.hover,
                  curve: Curves.easeOut,
                  width: 60,
                  height: 60,
                  padding: const EdgeInsets.all(2),
                  decoration: BoxDecoration(
                    color: c.surface,
                    borderRadius: AppRadius.stage,
                    border: Border.all(
                      color: tileBorderColor,
                      width: tileBorderWidth,
                    ),
                  ),
                  child: thumb,
                ),
                const SizedBox(height: 3),
                Text(
                  isDisabled
                      ? 'Too long'
                      : (widget.item.type == MediaType.video &&
                                widget.item.durationSec > 0
                            ? formatDurationShort(widget.item.durationSec)
                            : 'GIF'),
                  style: AppTypography.microTag(
                    c,
                    color: isDisabled ? c.warningText : c.inkMuted,
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
