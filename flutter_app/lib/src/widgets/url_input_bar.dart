import 'package:flutter/foundation.dart';
import 'package:material_ui/material_ui.dart';

import '../theme/app_theme.dart';

class UrlInputBar extends StatefulWidget {
  const UrlInputBar({
    super.key,
    required this.controller,
    required this.focusNode,
    required this.isBusy,
    required this.isNarrow,
    required this.hasText,
    required this.pasteConfirmed,
    required this.isMacOs,
    required this.onSubmit,
    required this.onPaste,
    required this.onClear,
    required this.onTryExample,
    this.inputError,
    this.pasteHint,
  });

  final TextEditingController controller;
  final FocusNode focusNode;
  final bool isBusy;
  final bool isNarrow;
  final bool hasText;
  final bool pasteConfirmed;
  final bool isMacOs;
  final VoidCallback onSubmit;
  final VoidCallback onPaste;
  final VoidCallback onClear;
  final VoidCallback onTryExample;
  final String? inputError;
  final String? pasteHint;

  @override
  State<UrlInputBar> createState() => _UrlInputBarState();
}

class _UrlInputBarState extends State<UrlInputBar> {
  bool _hovered = false;
  bool _focused = false;
  bool _ctaPressed = false;
  bool _ctaHovered = false;
  bool _ctaFocused = false;
  bool _exampleHovered = false;
  bool _exampleFocused = false;
  bool _pasteHovered = false;
  bool _pasteFocused = false;
  bool _clearFocused = false;

  @override
  void initState() {
    super.initState();
    widget.focusNode.canRequestFocus = !widget.isBusy;
    widget.focusNode.addListener(_handleFocusChange);
  }

  @override
  void didUpdateWidget(covariant UrlInputBar oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.focusNode != widget.focusNode) {
      oldWidget.focusNode.removeListener(_handleFocusChange);
      oldWidget.focusNode.canRequestFocus = true;
      widget.focusNode.addListener(_handleFocusChange);
    }
    if (widget.isBusy) {
      if (widget.focusNode.hasFocus) {
        widget.focusNode.unfocus();
      }
      widget.focusNode.canRequestFocus = false;
    } else if (!widget.focusNode.canRequestFocus) {
      widget.focusNode.canRequestFocus = true;
    }
  }

  void _handleSubmit() {
    if (widget.isBusy) return;
    widget.focusNode.unfocus();
    FocusManager.instance.primaryFocus?.unfocus();
    widget.onSubmit();
  }

  @override
  void dispose() {
    widget.focusNode.removeListener(_handleFocusChange);
    super.dispose();
  }

  void _handleFocusChange() {
    if (mounted) {
      setState(() => _focused = widget.focusNode.hasFocus);
    }
  }

  Color _borderColor(PulseColors c) {
    if (widget.inputError != null) return c.error;
    if (_focused) return c.inkPrimary;
    if (_hovered) return c.borderStrong;
    return c.borderHairline;
  }

  Widget _buildPasteButton(PulseColors c) {
    return Semantics(
      button: true,
      enabled: !widget.isBusy,
      label: widget.pasteConfirmed
          ? 'Link pasted'
          : 'Paste link from clipboard',
      child: FocusableActionDetector(
        enabled: !widget.isBusy,
        mouseCursor: widget.isBusy
            ? SystemMouseCursors.basic
            : SystemMouseCursors.click,
        onShowHoverHighlight: (h) => setState(() => _pasteHovered = h),
        onShowFocusHighlight: (f) => setState(() => _pasteFocused = f),
        actions: {
          ActivateIntent: CallbackAction<ActivateIntent>(
            onInvoke: (_) {
              if (!widget.isBusy) widget.onPaste();
              return null;
            },
          ),
        },
        child: GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTap: widget.isBusy ? null : widget.onPaste,
          child: Container(
            constraints: const BoxConstraints(minHeight: 44, minWidth: 44),
            alignment: Alignment.center,
            child: AnimatedContainer(
              duration: AppDurations.hover,
              curve: Curves.easeOut,
              height: 36,
              padding: const EdgeInsets.symmetric(horizontal: 10),
              decoration: BoxDecoration(
                color: widget.pasteConfirmed
                    ? c.successTint
                    : (_pasteHovered
                          ? c.borderHairline.withValues(alpha: 0.45)
                          : c.surfaceSunken),
                borderRadius: AppRadius.stage,
                border: Border.all(
                  color: _pasteFocused
                      ? c.inkPrimary
                      : (widget.pasteConfirmed
                            ? c.successBorder
                            : c.borderHairline),
                  width: _pasteFocused ? 2 : 1,
                ),
              ),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Icon(
                    widget.pasteConfirmed
                        ? Icons.check_rounded
                        : Icons.content_paste_rounded,
                    size: 15,
                    color: widget.pasteConfirmed
                        ? c.successText
                        : c.inkSecondary,
                  ),
                  const SizedBox(width: 5),
                  Text(
                    widget.pasteConfirmed ? 'Pasted' : 'Paste',
                    style: AppTypography.labelControl(
                      c,
                      color: widget.pasteConfirmed
                          ? c.successText
                          : (widget.isBusy ? c.inkMuted : c.inkPrimary),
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

  Widget _buildClearButton(PulseColors c) {
    return Semantics(
      button: true,
      label: 'Clear link',
      child: Tooltip(
        message: 'Clear',
        child: FocusableActionDetector(
          mouseCursor: SystemMouseCursors.click,
          onShowFocusHighlight: (f) => setState(() => _clearFocused = f),
          actions: {
            ActivateIntent: CallbackAction<ActivateIntent>(
              onInvoke: (_) {
                widget.onClear();
                return null;
              },
            ),
          },
          child: GestureDetector(
            behavior: HitTestBehavior.opaque,
            onTap: widget.onClear,
            child: SizedBox(
              width: 44,
              height: 44,
              child: Center(
                child: Container(
                  width: 32,
                  height: 32,
                  decoration: BoxDecoration(
                    borderRadius: AppRadius.stage,
                    border: _clearFocused
                        ? Border.all(color: c.inkPrimary, width: 2)
                        : null,
                  ),
                  child: Icon(
                    Icons.close_rounded,
                    size: 18,
                    color: _clearFocused ? c.inkPrimary : c.inkMuted,
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildPrimaryCta(PulseColors c, {required bool fullWidth}) {
    final bg = widget.isBusy
        ? c.surfaceSunken
        : (_ctaPressed
              ? c.accentPressed
              : (_ctaHovered ? c.accentHover : c.accentPrimary));
    final fg = widget.isBusy ? c.inkSecondary : c.inkInverse;

    return Semantics(
      button: true,
      enabled: !widget.isBusy,
      label: widget.isBusy ? 'Working on your GIF' : 'Get GIF',
      child: FocusableActionDetector(
        enabled: !widget.isBusy,
        mouseCursor: widget.isBusy
            ? SystemMouseCursors.basic
            : SystemMouseCursors.click,
        onShowHoverHighlight: (h) => setState(() {
          _ctaHovered = h;
          if (!h) _ctaPressed = false;
        }),
        onShowFocusHighlight: (f) => setState(() => _ctaFocused = f),
        actions: {
          ActivateIntent: CallbackAction<ActivateIntent>(
            onInvoke: (_) {
              _handleSubmit();
              return null;
            },
          ),
        },
        child: GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTapDown: widget.isBusy
              ? null
              : (_) => setState(() => _ctaPressed = true),
          onTapUp: widget.isBusy
              ? null
              : (_) => setState(() => _ctaPressed = false),
          onTapCancel: () => setState(() => _ctaPressed = false),
          onTap: widget.isBusy ? null : _handleSubmit,
          child: AnimatedScale(
            scale: _ctaPressed ? 0.985 : 1.0,
            duration: AppDurations.press,
            curve: AppDurations.standard,
            child: SizedBox(
              width: fullWidth ? double.infinity : null,
              height: fullWidth ? 48 : 44,
              child: ConstrainedBox(
                constraints: BoxConstraints(minWidth: fullWidth ? 0 : 104),
                child: AnimatedContainer(
                  duration: AppDurations.hover,
                  curve: Curves.easeOut,
                  padding: const EdgeInsets.symmetric(horizontal: 18),
                  decoration: BoxDecoration(
                    color: bg,
                    borderRadius: fullWidth
                        ? AppRadius.control
                        : AppRadius.stage,
                    border: _ctaFocused
                        ? Border.all(color: c.inkPrimary, width: 2)
                        : (widget.isBusy
                              ? Border.all(color: c.borderHairline)
                              : null),
                  ),
                  child: Row(
                    mainAxisSize: fullWidth
                        ? MainAxisSize.max
                        : MainAxisSize.min,
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      if (widget.isBusy) ...[
                        SizedBox(
                          width: 14,
                          height: 14,
                          child: CircularProgressIndicator(
                            strokeWidth: 1.8,
                            color: c.inkSecondary,
                          ),
                        ),
                        const SizedBox(width: AppSpacing.s8),
                      ],
                      Text(
                        widget.isBusy ? 'Working…' : 'Get GIF',
                        style: AppTypography.labelButton(
                          c,
                          color: fg,
                          isMobile: widget.isNarrow,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final borderW = (widget.inputError != null || _focused) ? 1.5 : 1.0;

    final inputField = Expanded(
      child: IgnorePointer(
        ignoring: widget.isBusy,
        child: TextField(
          controller: widget.controller,
          focusNode: widget.focusNode,
          readOnly: false,
          autocorrect: false,
          enableSuggestions: false,
          keyboardType: TextInputType.url,
          textInputAction: TextInputAction.go,
          onTapUpOutside: (_) => widget.focusNode.unfocus(),
          onSubmitted: (_) => _handleSubmit(),
          style: AppTypography.body(c, color: c.inkPrimary, fontSize: 15),
          decoration: InputDecoration(
            hintText: 'Paste an X or Twitter post link…',
            hintStyle: AppTypography.body(c, color: c.inkMuted, fontSize: 15),
            filled: false,
            border: InputBorder.none,
            enabledBorder: InputBorder.none,
            focusedBorder: InputBorder.none,
            errorBorder: InputBorder.none,
            focusedErrorBorder: InputBorder.none,
            contentPadding: const EdgeInsets.symmetric(
              horizontal: 10,
              vertical: 14,
            ),
            isDense: true,
          ),
        ),
      ),
    );

    final inputBarContainer = MouseRegion(
      onEnter: (_) => setState(() => _hovered = true),
      onExit: (_) => setState(() => _hovered = false),
      child: AnimatedContainer(
        duration: AppDurations.focus,
        curve: Curves.easeOut,
        height: widget.isNarrow ? 52 : 56,
        padding: EdgeInsets.only(left: 14, right: widget.isNarrow ? 8 : 6),
        decoration: BoxDecoration(
          color: c.surface,
          borderRadius: AppRadius.control,
          border: Border.all(color: _borderColor(c), width: borderW),
          boxShadow: isDark ? null : AppShadows.cardLight,
        ),
        child: Row(
          children: [
            Icon(Icons.link_rounded, size: 18, color: c.inkMuted),
            inputField,
            if (widget.hasText) _buildClearButton(c),
            const SizedBox(width: AppSpacing.s4),
            _buildPasteButton(c),
            if (!widget.isNarrow) ...[
              const SizedBox(width: 6),
              _buildPrimaryCta(c, fullWidth: false),
            ],
          ],
        ),
      ),
    );

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        inputBarContainer,
        if (widget.isNarrow) ...[
          const SizedBox(height: AppSpacing.s8),
          _buildPrimaryCta(c, fullWidth: true),
        ],
        if (widget.inputError != null) ...[
          const SizedBox(height: AppSpacing.s8),
          Text(
            widget.inputError!,
            style: AppTypography.caption(c, color: c.errorText),
          ),
        ],
        if (widget.pasteHint != null) ...[
          const SizedBox(height: AppSpacing.s8),
          Text(
            widget.pasteHint!,
            style: AppTypography.caption(c, color: c.infoText),
          ),
        ],
        const SizedBox(height: AppSpacing.s8),
        Row(
          children: [
            Semantics(
              button: true,
              enabled: !widget.isBusy,
              label: 'Try example post',
              child: FocusableActionDetector(
                enabled: !widget.isBusy,
                mouseCursor: widget.isBusy
                    ? SystemMouseCursors.basic
                    : SystemMouseCursors.click,
                onShowHoverHighlight: (h) =>
                    setState(() => _exampleHovered = h),
                onShowFocusHighlight: (f) =>
                    setState(() => _exampleFocused = f),
                actions: {
                  ActivateIntent: CallbackAction<ActivateIntent>(
                    onInvoke: (_) {
                      if (!widget.isBusy) widget.onTryExample();
                      return null;
                    },
                  ),
                },
                child: GestureDetector(
                  behavior: HitTestBehavior.opaque,
                  onTap: widget.isBusy ? null : widget.onTryExample,
                  child: Container(
                    constraints: const BoxConstraints(
                      minHeight: 44,
                      minWidth: 44,
                    ),
                    alignment: Alignment.centerLeft,
                    padding: const EdgeInsets.symmetric(horizontal: 2),
                    decoration: BoxDecoration(
                      borderRadius: AppRadius.tag,
                      border: _exampleFocused
                          ? Border.all(color: c.inkPrimary, width: 2)
                          : null,
                    ),
                    child: Text(
                      'Try example post',
                      style:
                          AppTypography.labelControl(
                            c,
                            color: widget.isBusy ? c.inkMuted : c.accentText,
                          ).copyWith(
                            decoration:
                                (_exampleHovered || _exampleFocused) &&
                                    !widget.isBusy
                                ? TextDecoration.underline
                                : TextDecoration.none,
                            decorationColor: c.accentText,
                          ),
                    ),
                  ),
                ),
              ),
            ),
            const Spacer(),
            if (kIsWeb && !widget.isNarrow)
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 3),
                decoration: BoxDecoration(
                  color: c.surfaceSunken,
                  borderRadius: AppRadius.tag,
                  border: Border.all(color: c.borderHairline),
                ),
                child: Text(
                  widget.isMacOs ? '⌘V' : 'Ctrl+V',
                  style: AppTypography.microTag(c, color: c.inkMuted),
                ),
              ),
          ],
        ),
      ],
    );
  }
}
