import 'package:material_ui/material_ui.dart';

import '../services/gif_api_client.dart';
import '../theme/app_theme.dart';

Future<void> showServerSettingsSheet(
  BuildContext context, {
  required String currentAddress,
  required String defaultAddress,
  required Future<void> Function(String? address) onSave,
}) {
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    builder: (ctx) => _ServerSettingsSheetBody(
      currentAddress: currentAddress,
      defaultAddress: defaultAddress,
      onSave: onSave,
    ),
  );
}

class _ServerSettingsSheetBody extends StatefulWidget {
  const _ServerSettingsSheetBody({
    required this.currentAddress,
    required this.defaultAddress,
    required this.onSave,
  });

  final String currentAddress;
  final String defaultAddress;
  final Future<void> Function(String? address) onSave;

  @override
  State<_ServerSettingsSheetBody> createState() =>
      _ServerSettingsSheetBodyState();
}

class _ServerSettingsSheetBodyState extends State<_ServerSettingsSheetBody> {
  late final TextEditingController _controller;
  String? _validationError;
  bool _saving = false;

  @override
  void initState() {
    super.initState();
    _controller = TextEditingController(text: widget.currentAddress);
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  Future<void> _handleSave() async {
    final raw = _controller.text.trim();
    if (raw.isEmpty) {
      await _handleReset();
      return;
    }
    final normalized = normalizeAndValidateServerUrl(raw);
    if (normalized == null) {
      setState(() {
        _validationError =
            'Please enter a valid web address starting with https://.';
      });
      return;
    }
    setState(() {
      _validationError = null;
      _saving = true;
    });
    await widget.onSave(normalized);
    if (mounted) {
      Navigator.of(context).pop();
    }
  }

  Future<void> _handleReset() async {
    setState(() {
      _validationError = null;
      _saving = true;
    });
    await widget.onSave(null);
    if (mounted) {
      Navigator.of(context).pop();
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final bottomInset = MediaQuery.viewInsetsOf(context).bottom;

    return Padding(
      padding: EdgeInsets.fromLTRB(
        AppSpacing.s20,
        AppSpacing.s12,
        AppSpacing.s20,
        AppSpacing.s24 + bottomInset,
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Center(
            child: Container(
              width: 36,
              height: 4,
              decoration: BoxDecoration(
                color: c.borderHairline,
                borderRadius: BorderRadius.circular(2),
              ),
            ),
          ),
          const SizedBox(height: AppSpacing.s16),
          Text(
            'Server address',
            style: AppTypography.sectionTitle(c, isMobile: true),
          ),
          const SizedBox(height: AppSpacing.s4),
          Text(
            'Only change this if PulseGIF moved to a new address.',
            style: AppTypography.caption(c, color: c.inkSecondary),
          ),
          const SizedBox(height: AppSpacing.s16),
          TextField(
            controller: _controller,
            autocorrect: false,
            enableSuggestions: false,
            keyboardType: TextInputType.url,
            textInputAction: TextInputAction.done,
            onSubmitted: (_) => _handleSave(),
            style: AppTypography.body(c, color: c.inkPrimary, fontSize: 14),
            decoration: InputDecoration(
              hintText: widget.defaultAddress,
              errorText: _validationError,
            ),
          ),
          const SizedBox(height: AppSpacing.s8),
          TextButton(
            onPressed: _saving ? null : _handleReset,
            child: const Text('Reset to default'),
          ),
          const SizedBox(height: AppSpacing.s12),
          Row(
            children: [
              Expanded(
                child: OutlinedButton(
                  onPressed: _saving ? null : () => Navigator.of(context).pop(),
                  child: const Text('Cancel'),
                ),
              ),
              const SizedBox(width: AppSpacing.s12),
              Expanded(
                child: FilledButton(
                  onPressed: _saving ? null : _handleSave,
                  child: const Text('Save'),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}
