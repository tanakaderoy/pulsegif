import 'package:material_ui/material_ui.dart';

import '../models/tweet_media.dart';
import '../theme/app_theme.dart';

class QualityToggle extends StatelessWidget {
  const QualityToggle({
    super.key,
    required this.value,
    required this.isNarrow,
    required this.onChanged,
  });

  final QualityPreset value;
  final bool isNarrow;
  final ValueChanged<QualityPreset> onChanged;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final disableAnimations = MediaQuery.disableAnimationsOf(context);
    final helperText = value == QualityPreset.original
        ? 'Sharpest look and smooth motion'
        : 'Smaller file for Discord, Slack, and texting';

    final track = Container(
      height: isNarrow ? 48 : 44,
      width: isNarrow ? double.infinity : 228,
      padding: const EdgeInsets.all(3),
      decoration: BoxDecoration(
        color: c.surfaceSunken,
        borderRadius: AppRadius.control,
        border: Border.all(color: c.borderHairline),
      ),
      child: Stack(
        children: [
          AnimatedAlign(
            alignment: value == QualityPreset.original
                ? Alignment.centerLeft
                : Alignment.centerRight,
            duration: disableAnimations ? Duration.zero : AppDurations.segment,
            curve: AppDurations.standard,
            child: FractionallySizedBox(
              widthFactor: 0.5,
              heightFactor: 1.0,
              child: Container(
                decoration: BoxDecoration(
                  color: c.surfaceRaised,
                  borderRadius: BorderRadius.circular(7),
                  border: isDark ? Border.all(color: c.borderHairline) : null,
                  boxShadow: isDark
                      ? AppShadows.raisedDark
                      : AppShadows.raisedLight,
                ),
              ),
            ),
          ),
          Row(
            children: [
              _SegmentButton(
                label: 'Original',
                selected: value == QualityPreset.original,
                onTap: () => onChanged(QualityPreset.original),
              ),
              _SegmentButton(
                label: 'Compact',
                selected: value == QualityPreset.compact,
                onTap: () => onChanged(QualityPreset.compact),
              ),
            ],
          ),
        ],
      ),
    );

    if (isNarrow) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          track,
          const SizedBox(height: AppSpacing.s8),
          Text(helperText, style: AppTypography.caption(c)),
        ],
      );
    }

    return Row(
      children: [
        track,
        const SizedBox(width: AppSpacing.s16),
        Expanded(child: Text(helperText, style: AppTypography.caption(c))),
      ],
    );
  }
}

class _SegmentButton extends StatefulWidget {
  const _SegmentButton({
    required this.label,
    required this.selected,
    required this.onTap,
  });

  final String label;
  final bool selected;
  final VoidCallback onTap;

  @override
  State<_SegmentButton> createState() => _SegmentButtonState();
}

class _SegmentButtonState extends State<_SegmentButton> {
  bool _hovered = false;
  bool _focused = false;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Expanded(
      child: Semantics(
        button: true,
        selected: widget.selected,
        label: '${widget.label} quality',
        child: FocusableActionDetector(
          mouseCursor: SystemMouseCursors.click,
          onShowHoverHighlight: (h) => setState(() => _hovered = h),
          onShowFocusHighlight: (f) => setState(() => _focused = f),
          actions: {
            ActivateIntent: CallbackAction<ActivateIntent>(
              onInvoke: (_) {
                widget.onTap();
                return null;
              },
            ),
          },
          child: GestureDetector(
            behavior: HitTestBehavior.opaque,
            onTap: widget.onTap,
            child: Container(
              constraints: const BoxConstraints(minHeight: 44),
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(7),
                border: _focused
                    ? Border.all(color: c.inkPrimary, width: 2)
                    : null,
              ),
              child: Center(
                child: Text(
                  widget.label,
                  style: AppTypography.labelControl(
                    c,
                    weight: widget.selected ? FontWeight.w600 : FontWeight.w500,
                    color: widget.selected || _hovered || _focused
                        ? c.inkPrimary
                        : c.inkSecondary,
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
