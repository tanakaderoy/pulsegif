import 'package:material_ui/material_ui.dart';

import '../pulse_controller.dart';
import '../theme/app_theme.dart';

class StageProgressRail extends StatefulWidget {
  const StageProgressRail({
    super.key,
    required this.stage,
    required this.elapsedSeconds,
    required this.isNarrow,
  });

  final ConversionStage stage;
  final int elapsedSeconds;
  final bool isNarrow;

  @override
  State<StageProgressRail> createState() => _StageProgressRailState();
}

class _StageProgressRailState extends State<StageProgressRail>
    with SingleTickerProviderStateMixin {
  late final AnimationController _sweepController;

  @override
  void initState() {
    super.initState();
    _sweepController = AnimationController(
      vsync: this,
      duration: AppDurations.sweep,
    )..repeat();
  }

  @override
  void dispose() {
    _sweepController.dispose();
    super.dispose();
  }

  int get _activeIndex {
    switch (widget.stage) {
      case ConversionStage.findingPost:
        return 0;
      case ConversionStage.converting:
        return 1;
      case ConversionStage.ready:
        return 2;
      case ConversionStage.idle:
        return -1;
    }
  }

  String get _statusCopy {
    switch (widget.stage) {
      case ConversionStage.findingPost:
        return 'Finding your post…';
      case ConversionStage.converting:
        return 'Creating your looping GIF…';
      case ConversionStage.ready:
        return 'Done.';
      case ConversionStage.idle:
        return '';
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final disableAnimations = MediaQuery.disableAnimationsOf(context);
    final activeIdx = _activeIndex;

    final steps = [('Finding post', 0), ('Converting to GIF', 1), ('Ready', 2)];

    Widget buildNode(int idx) {
      final isDone = idx < activeIdx || widget.stage == ConversionStage.ready;
      final isActive =
          idx == activeIdx && widget.stage != ConversionStage.ready;

      if (isDone) {
        return Container(
          width: 12,
          height: 12,
          decoration: BoxDecoration(color: c.success, shape: BoxShape.circle),
          child: Icon(
            Icons.check_rounded,
            size: 9,
            color: isDark ? c.canvas : c.surface,
          ),
        );
      }
      if (isActive) {
        return Container(
          width: 14,
          height: 14,
          decoration: BoxDecoration(
            shape: BoxShape.circle,
            color: c.surface,
            border: Border.all(color: c.accentPrimary, width: 1.5),
          ),
          child: Center(
            child: Container(
              width: 6,
              height: 6,
              decoration: BoxDecoration(
                color: c.accentPrimary,
                shape: BoxShape.circle,
              ),
            ),
          ),
        );
      }
      return Container(
        width: 10,
        height: 10,
        decoration: BoxDecoration(
          shape: BoxShape.circle,
          border: Border.all(color: c.borderStrong, width: 1.5),
        ),
      );
    }

    Widget buildHeader() {
      if (widget.isNarrow) {
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            for (final step in steps)
              Padding(
                padding: EdgeInsets.only(
                  bottom: step.$2 < 2 ? AppSpacing.s8 : 0,
                ),
                child: Row(
                  children: [
                    SizedBox(
                      width: 16,
                      child: Center(child: buildNode(step.$2)),
                    ),
                    const SizedBox(width: AppSpacing.s8),
                    Text(
                      step.$1,
                      style: AppTypography.labelControl(
                        c,
                        weight: step.$2 == activeIdx
                            ? FontWeight.w600
                            : FontWeight.w500,
                        color: step.$2 <= activeIdx ? c.inkPrimary : c.inkMuted,
                      ),
                    ),
                  ],
                ),
              ),
          ],
        );
      }

      return Row(
        children: [
          for (var i = 0; i < steps.length; i++) ...[
            Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                buildNode(i),
                const SizedBox(width: AppSpacing.s8),
                Text(
                  steps[i].$1,
                  style: AppTypography.labelControl(
                    c,
                    weight: i == activeIdx ? FontWeight.w600 : FontWeight.w500,
                    color: i <= activeIdx ? c.inkPrimary : c.inkMuted,
                  ),
                ),
              ],
            ),
            if (i < steps.length - 1)
              Expanded(
                child: Container(
                  height: 1,
                  margin: const EdgeInsets.symmetric(
                    horizontal: AppSpacing.s12,
                  ),
                  color: i < activeIdx ? c.success : c.borderHairline,
                ),
              ),
          ],
        ],
      );
    }

    final staticFraction = widget.stage == ConversionStage.ready
        ? 1.0
        : (widget.stage == ConversionStage.converting ? 0.66 : 0.33);

    return Semantics(
      liveRegion: true,
      label: _statusCopy,
      child: Container(
        width: double.infinity,
        padding: const EdgeInsets.all(AppSpacing.s20),
        decoration: BoxDecoration(
          color: c.surface,
          borderRadius: AppRadius.card,
          border: Border.all(color: c.borderHairline),
          boxShadow: isDark ? null : AppShadows.cardLight,
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            buildHeader(),
            const SizedBox(height: AppSpacing.s16),
            Row(
              children: [
                Expanded(
                  child: Text(
                    _statusCopy,
                    style: AppTypography.caption(c, color: c.inkSecondary),
                  ),
                ),
                if (widget.elapsedSeconds >= 4 &&
                    widget.stage != ConversionStage.ready)
                  Text(
                    'Usually a few seconds.',
                    style: AppTypography.caption(c, color: c.inkMuted),
                  ),
              ],
            ),
            const SizedBox(height: AppSpacing.s8),
            ClipRRect(
              borderRadius: BorderRadius.circular(1),
              child: Container(
                height: 2,
                width: double.infinity,
                color: c.surfaceSunken,
                child:
                    disableAnimations || widget.stage == ConversionStage.ready
                    ? FractionallySizedBox(
                        alignment: Alignment.centerLeft,
                        widthFactor: staticFraction,
                        child: Container(
                          color: widget.stage == ConversionStage.ready
                              ? c.success
                              : c.accentPrimary,
                        ),
                      )
                    : AnimatedBuilder(
                        animation: _sweepController,
                        builder: (context, _) {
                          final t = AppDurations.sweepCurve.transform(
                            _sweepController.value,
                          );
                          final alignX = -1.4 + (t * 2.8);
                          return Align(
                            alignment: Alignment(alignX, 0),
                            child: FractionallySizedBox(
                              widthFactor: 0.36,
                              child: Container(color: c.accentPrimary),
                            ),
                          );
                        },
                      ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Compact calm hairline bar used when switching presets/items while keeping
/// the current GIF preview visible.
class InlineUpdateHairline extends StatefulWidget {
  const InlineUpdateHairline({super.key, required this.label});

  final String label;

  @override
  State<InlineUpdateHairline> createState() => _InlineUpdateHairlineState();
}

class _InlineUpdateHairlineState extends State<InlineUpdateHairline>
    with SingleTickerProviderStateMixin {
  late final AnimationController _controller;

  @override
  void initState() {
    super.initState();
    _controller = AnimationController(vsync: this, duration: AppDurations.sweep)
      ..repeat();
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final disableAnimations = MediaQuery.disableAnimationsOf(context);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            Text(
              widget.label,
              style: AppTypography.caption(c, color: c.inkSecondary),
            ),
          ],
        ),
        const SizedBox(height: 6),
        ClipRRect(
          borderRadius: BorderRadius.circular(1),
          child: Container(
            height: 2,
            width: double.infinity,
            color: c.surfaceSunken,
            child: disableAnimations
                ? FractionallySizedBox(
                    alignment: Alignment.centerLeft,
                    widthFactor: 0.6,
                    child: Container(color: c.accentPrimary),
                  )
                : AnimatedBuilder(
                    animation: _controller,
                    builder: (context, _) {
                      final t = AppDurations.sweepCurve.transform(
                        _controller.value,
                      );
                      return Align(
                        alignment: Alignment(-1.4 + (t * 2.8), 0),
                        child: FractionallySizedBox(
                          widthFactor: 0.36,
                          child: Container(color: c.accentPrimary),
                        ),
                      );
                    },
                  ),
          ),
        ),
      ],
    );
  }
}
