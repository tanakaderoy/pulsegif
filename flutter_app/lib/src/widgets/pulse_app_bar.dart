import 'package:material_ui/material_ui.dart';

import '../theme/app_theme.dart';
import 'brand_mark.dart';

class PulseAppBar extends StatelessWidget {
  const PulseAppBar({
    super.key,
    required this.isScrolled,
    required this.isDark,
    required this.isMobile,
    required this.showServerSettings,
    required this.onToggleTheme,
    this.onOpenSettings,
  });

  final bool isScrolled;
  final bool isDark;
  final bool isMobile;
  final bool showServerSettings;
  final VoidCallback onToggleTheme;
  final VoidCallback? onOpenSettings;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final horizontalPad = isMobile ? AppSpacing.s16 : AppSpacing.s24;
    final barHeight = isMobile ? 56.0 : 64.0;

    return AnimatedContainer(
      duration: AppDurations.hover,
      curve: Curves.easeOut,
      height: barHeight,
      decoration: BoxDecoration(
        color: c.canvas,
        border: Border(
          bottom: BorderSide(
            color: isScrolled ? c.borderHairline : Colors.transparent,
            width: 1,
          ),
        ),
      ),
      child: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(
            maxWidth: AppSpacing.maxContentWidth + (AppSpacing.s24 * 2),
          ),
          child: Padding(
            padding: EdgeInsets.symmetric(horizontal: horizontalPad),
            child: Row(
              children: [
                Semantics(
                  label: 'PulseGIF',
                  header: false,
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      const PulseBrandMark(size: 24),
                      const SizedBox(width: AppSpacing.s8),
                      Text(
                        'PulseGIF',
                        style: AppTypography.wordmark(c, isMobile: isMobile),
                      ),
                    ],
                  ),
                ),
                const Spacer(),
                _BarIconButton(
                  tooltip: isDark
                      ? 'Switch to light mode'
                      : 'Switch to dark mode',
                  semanticLabel: isDark
                      ? 'Switch to light mode'
                      : 'Switch to dark mode',
                  icon: isDark
                      ? Icons.light_mode_outlined
                      : Icons.dark_mode_outlined,
                  onPressed: onToggleTheme,
                ),
                if (showServerSettings && onOpenSettings != null) ...[
                  const SizedBox(width: AppSpacing.s4),
                  _BarIconButton(
                    tooltip: 'Server address',
                    semanticLabel: 'Open server address settings',
                    icon: Icons.tune_rounded,
                    onPressed: onOpenSettings!,
                  ),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _BarIconButton extends StatefulWidget {
  const _BarIconButton({
    required this.tooltip,
    required this.semanticLabel,
    required this.icon,
    required this.onPressed,
  });

  final String tooltip;
  final String semanticLabel;
  final IconData icon;
  final VoidCallback onPressed;

  @override
  State<_BarIconButton> createState() => _BarIconButtonState();
}

class _BarIconButtonState extends State<_BarIconButton> {
  bool _hovered = false;
  bool _focused = false;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Semantics(
      button: true,
      label: widget.semanticLabel,
      excludeSemantics: true,
      child: Tooltip(
        message: widget.tooltip,
        child: FocusableActionDetector(
          mouseCursor: SystemMouseCursors.click,
          onShowHoverHighlight: (h) => setState(() => _hovered = h),
          onShowFocusHighlight: (f) => setState(() => _focused = f),
          actions: {
            ActivateIntent: CallbackAction<ActivateIntent>(
              onInvoke: (_) {
                widget.onPressed();
                return null;
              },
            ),
          },
          child: GestureDetector(
            behavior: HitTestBehavior.opaque,
            onTap: widget.onPressed,
            child: SizedBox(
              width: 48,
              height: 48,
              child: Center(
                child: Container(
                  width: 40,
                  height: 40,
                  decoration: BoxDecoration(
                    color: _hovered ? c.surfaceSunken : Colors.transparent,
                    borderRadius: AppRadius.stage,
                    border: _focused
                        ? Border.all(color: c.inkPrimary, width: 2)
                        : null,
                  ),
                  child: Icon(
                    widget.icon,
                    size: 19,
                    color: _hovered || _focused ? c.inkPrimary : c.inkSecondary,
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
