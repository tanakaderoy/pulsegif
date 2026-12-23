import 'package:material_ui/material_ui.dart';

import '../theme/app_theme.dart';

enum AlertVariant { error, warning, info, success }

class InlineAlertAction {
  const InlineAlertAction({
    required this.label,
    required this.onPressed,
    this.isPrimary = false,
  });

  final String label;
  final VoidCallback onPressed;
  final bool isPrimary;
}

class InlineAlertBanner extends StatelessWidget {
  const InlineAlertBanner({
    super.key,
    required this.variant,
    required this.message,
    this.headline,
    this.actions = const [],
    this.onDismiss,
    this.compact = false,
  });

  final AlertVariant variant;
  final String? headline;
  final String message;
  final List<InlineAlertAction> actions;
  final VoidCallback? onDismiss;
  final bool compact;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final (bg, border, iconColor, textColor, icon) = switch (variant) {
      AlertVariant.error => (
        c.errorTint,
        c.errorBorder,
        c.error,
        c.errorText,
        Icons.error_outline_rounded,
      ),
      AlertVariant.warning => (
        c.warningTint,
        c.warningBorder,
        c.warning,
        c.warningText,
        Icons.warning_amber_rounded,
      ),
      AlertVariant.success => (
        c.successTint,
        c.successBorder,
        c.success,
        c.successText,
        Icons.check_circle_outline_rounded,
      ),
      AlertVariant.info => (
        c.infoTint,
        c.infoBorder,
        c.info,
        c.infoText,
        Icons.info_outline_rounded,
      ),
    };

    return Semantics(
      liveRegion:
          variant == AlertVariant.error || variant == AlertVariant.success,
      child: Container(
        width: double.infinity,
        padding: EdgeInsets.fromLTRB(
          compact ? 12 : AppSpacing.s16,
          compact ? 8 : 12,
          onDismiss != null ? 4 : (compact ? 12 : AppSpacing.s16),
          compact ? 8 : 12,
        ),
        decoration: BoxDecoration(
          color: bg,
          borderRadius: AppRadius.control,
          border: Border.all(color: border),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              crossAxisAlignment: CrossAxisAlignment.center,
              children: [
                Icon(icon, size: compact ? 16 : 18, color: iconColor),
                const SizedBox(width: AppSpacing.s8),
                Expanded(
                  child: Padding(
                    padding: const EdgeInsets.symmetric(vertical: 2),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        if (headline != null && headline!.isNotEmpty) ...[
                          Text(
                            headline!,
                            style: AppTypography.labelControl(
                              c,
                              weight: FontWeight.w600,
                              color: textColor,
                            ),
                          ),
                          const SizedBox(height: 2),
                        ],
                        Text(
                          message,
                          style: compact
                              ? AppTypography.caption(c, color: textColor)
                              : AppTypography.body(
                                  c,
                                  color: textColor,
                                  fontSize: 14,
                                ),
                        ),
                      ],
                    ),
                  ),
                ),
                if (onDismiss != null)
                  _AlertDismissButton(color: textColor, onPressed: onDismiss!),
              ],
            ),
            if (actions.isNotEmpty) ...[
              const SizedBox(height: AppSpacing.s4),
              Padding(
                padding: const EdgeInsets.only(left: 26),
                child: Wrap(
                  spacing: AppSpacing.s12,
                  runSpacing: AppSpacing.s4,
                  children: [
                    for (final action in actions)
                      _AlertTextAction(
                        label: action.label,
                        color: textColor,
                        bold: action.isPrimary,
                        onPressed: action.onPressed,
                      ),
                  ],
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class _AlertDismissButton extends StatefulWidget {
  const _AlertDismissButton({required this.color, required this.onPressed});

  final Color color;
  final VoidCallback onPressed;

  @override
  State<_AlertDismissButton> createState() => _AlertDismissButtonState();
}

class _AlertDismissButtonState extends State<_AlertDismissButton> {
  bool _focused = false;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Semantics(
      button: true,
      label: 'Dismiss',
      excludeSemantics: true,
      child: Tooltip(
        message: 'Dismiss',
        child: FocusableActionDetector(
          mouseCursor: SystemMouseCursors.click,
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
              width: 44,
              height: 44,
              child: Center(
                child: Container(
                  width: 32,
                  height: 32,
                  decoration: BoxDecoration(
                    borderRadius: AppRadius.stage,
                    border: _focused
                        ? Border.all(color: c.inkPrimary, width: 2)
                        : null,
                  ),
                  child: Icon(
                    Icons.close_rounded,
                    size: 16,
                    color: widget.color,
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

class _AlertTextAction extends StatefulWidget {
  const _AlertTextAction({
    required this.label,
    required this.color,
    required this.bold,
    required this.onPressed,
  });

  final String label;
  final Color color;
  final bool bold;
  final VoidCallback onPressed;

  @override
  State<_AlertTextAction> createState() => _AlertTextActionState();
}

class _AlertTextActionState extends State<_AlertTextAction> {
  bool _hovered = false;
  bool _focused = false;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Semantics(
      button: true,
      label: widget.label,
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
                            weight: widget.bold
                                ? FontWeight.w600
                                : FontWeight.w500,
                            color: widget.color,
                          ).copyWith(
                            decoration: widget.bold || _hovered || _focused
                                ? TextDecoration.underline
                                : TextDecoration.none,
                            decorationColor: widget.color,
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
