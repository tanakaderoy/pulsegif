import 'package:material_ui/material_ui.dart';

import '../theme/app_theme.dart';

class FooterSteps extends StatelessWidget {
  const FooterSteps({super.key, required this.isMediumUp});

  final bool isMediumUp;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;

    const steps = [
      (
        '01',
        'Copy the post link',
        'From X on the web or directly from the Share menu.',
      ),
      (
        '02',
        'Choose quality',
        'Original for sharpness, Compact for fast chats.',
      ),
      (
        '03',
        'Save the real GIF',
        'Loops cleanly in any chat, doc, or gallery.',
      ),
    ];

    Widget buildStep((String, String, String) step) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(step.$1, style: AppTypography.microTag(c, color: c.accentText)),
          const SizedBox(height: 6),
          Text(
            step.$2,
            style: AppTypography.labelButton(c, color: c.inkPrimary),
          ),
          const SizedBox(height: 4),
          Text(
            step.$3,
            style: AppTypography.body(c, color: c.inkSecondary, fontSize: 13),
          ),
        ],
      );
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Divider(color: c.borderHairline, height: 1, thickness: 1),
        const SizedBox(height: AppSpacing.s24),
        if (isMediumUp)
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(child: buildStep(steps[0])),
              const SizedBox(width: AppSpacing.s24),
              Expanded(child: buildStep(steps[1])),
              const SizedBox(width: AppSpacing.s24),
              Expanded(child: buildStep(steps[2])),
            ],
          )
        else
          Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              buildStep(steps[0]),
              const SizedBox(height: AppSpacing.s20),
              buildStep(steps[1]),
              const SizedBox(height: AppSpacing.s20),
              buildStep(steps[2]),
            ],
          ),
        const SizedBox(height: AppSpacing.s24),
        Divider(color: c.borderHairline, height: 1, thickness: 1),
        const SizedBox(height: AppSpacing.s20),
        Text(
          'Why does X save GIFs as MP4?',
          style: AppTypography.labelControl(
            c,
            weight: FontWeight.w600,
            color: c.inkPrimary,
          ),
        ),
        const SizedBox(height: 6),
        ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 620),
          child: Text(
            'X converts uploaded GIFs into silent looping videos to reduce file size. '
            'PulseGIF turns them back into standard .gif files that loop everywhere you paste or send them.',
            style: AppTypography.body(c, color: c.inkSecondary, fontSize: 13),
          ),
        ),
        const SizedBox(height: AppSpacing.s20),
        Text(
          'Free · No signup · No watermarks · Nothing stored',
          style: AppTypography.caption(c, color: c.inkMuted),
        ),
      ],
    );
  }
}
