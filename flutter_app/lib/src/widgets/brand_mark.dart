import 'package:material_ui/material_ui.dart';

import '../theme/app_theme.dart';

/// Compact 24x24 flat proof-frame brand mark.
/// Zero gradients, zero shadows, zero purple hues.
class PulseBrandMark extends StatelessWidget {
  const PulseBrandMark({super.key, this.size = 24});

  final double size;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Semantics(
      excludeSemantics: true,
      child: SizedBox(
        width: size,
        height: size,
        child: CustomPaint(
          painter: _BrandMarkPainter(
            frameColor: c.inkPrimary,
            accentColor: c.accentPrimary,
          ),
        ),
      ),
    );
  }
}

class _BrandMarkPainter extends CustomPainter {
  _BrandMarkPainter({required this.frameColor, required this.accentColor});

  final Color frameColor;
  final Color accentColor;

  @override
  void paint(Canvas canvas, Size size) {
    final scale = size.width / 24.0;
    final framePaint = Paint()
      ..color = frameColor
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2.0 * scale;

    final rrect = RRect.fromRectAndRadius(
      Rect.fromLTWH(2 * scale, 2 * scale, 20 * scale, 20 * scale),
      Radius.circular(6 * scale),
    );
    canvas.drawRRect(rrect, framePaint);

    // Flat blue aperture / loop wedge inside the proof frame
    final wedgePaint = Paint()
      ..color = accentColor
      ..style = PaintingStyle.fill;

    final wedge = Path()
      ..moveTo(8.5 * scale, 7.5 * scale)
      ..lineTo(17.0 * scale, 12.0 * scale)
      ..lineTo(8.5 * scale, 16.5 * scale)
      ..close();
    canvas.drawPath(wedge, wedgePaint);
  }

  @override
  bool shouldRepaint(covariant _BrandMarkPainter oldDelegate) {
    return oldDelegate.frameColor != frameColor ||
        oldDelegate.accentColor != accentColor;
  }
}
