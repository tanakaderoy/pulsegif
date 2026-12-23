import 'package:flutter/services.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:material_ui/material_ui.dart';

/// Semantic color tokens for PulseGIF ("Contact Sheet").
/// Zero hues fall within the banned 245°-325° purple/violet range.
@immutable
class PulseColors extends ThemeExtension<PulseColors> {
  const PulseColors({
    required this.canvas,
    required this.surface,
    required this.surfaceRaised,
    required this.surfaceSunken,
    required this.surfaceChecker,
    required this.borderHairline,
    required this.borderSubtleHover,
    required this.borderStrong,
    required this.inkPrimary,
    required this.inkSecondary,
    required this.inkMuted,
    required this.inkInverse,
    required this.accentPrimary,
    required this.accentHover,
    required this.accentPressed,
    required this.accentTint,
    required this.accentBorder,
    required this.accentText,
    required this.success,
    required this.successText,
    required this.successTint,
    required this.successBorder,
    required this.warning,
    required this.warningText,
    required this.warningTint,
    required this.warningBorder,
    required this.error,
    required this.errorText,
    required this.errorTint,
    required this.errorBorder,
    required this.info,
    required this.infoText,
    required this.infoTint,
    required this.infoBorder,
  });

  final Color canvas;
  final Color surface;
  final Color surfaceRaised;
  final Color surfaceSunken;
  final Color surfaceChecker;
  final Color borderHairline;
  final Color borderSubtleHover;
  final Color borderStrong;
  final Color inkPrimary;
  final Color inkSecondary;
  final Color inkMuted;
  final Color inkInverse;
  final Color accentPrimary;
  final Color accentHover;
  final Color accentPressed;
  final Color accentTint;
  final Color accentBorder;
  final Color accentText;
  final Color success;
  final Color successText;
  final Color successTint;
  final Color successBorder;
  final Color warning;
  final Color warningText;
  final Color warningTint;
  final Color warningBorder;
  final Color error;
  final Color errorText;
  final Color errorTint;
  final Color errorBorder;
  final Color info;
  final Color infoText;
  final Color infoTint;
  final Color infoBorder;

  /// Light mode — Studio Ice-Paper + Cobalt Blue
  static const PulseColors light = PulseColors(
    canvas: Color(0xFFF5F7FA),
    surface: Color(0xFFFFFFFF),
    surfaceRaised: Color(0xFFFFFFFF),
    surfaceSunken: Color(0xFFEDF1F7),
    surfaceChecker: Color(0xFFE2E8F0),
    borderHairline: Color(0xFFD5DCE6),
    borderSubtleHover: Color(0xFFB8C4D4),
    borderStrong: Color(0xFF6E7D91),
    inkPrimary: Color(0xFF0F172A),
    inkSecondary: Color(0xFF334155),
    inkMuted: Color(0xFF526277),
    inkInverse: Color(0xFFFFFFFF),
    accentPrimary: Color(0xFF0B57D0),
    accentHover: Color(0xFF0842A0),
    accentPressed: Color(0xFF06327D),
    accentTint: Color(0xFFE8F0FE),
    accentBorder: Color(0xFFA8C7FA),
    accentText: Color(0xFF0B57D0),
    success: Color(0xFF1F6E4A),
    successText: Color(0xFF195C3D),
    successTint: Color(0xFFE8F3EC),
    successBorder: Color(0xFFB3D6C2),
    warning: Color(0xFF945808),
    warningText: Color(0xFF7C4906),
    warningTint: Color(0xFFFCF2E3),
    warningBorder: Color(0xFFE6C99E),
    error: Color(0xFFA62639),
    errorText: Color(0xFF8D1E2F),
    errorTint: Color(0xFFFBEBEC),
    errorBorder: Color(0xFFE4B7BC),
    info: Color(0xFF3F4D56),
    infoText: Color(0xFF344048),
    infoTint: Color(0xFFEDF0F2),
    infoBorder: Color(0xFFC5CDD2),
  );

  /// Dark mode — Midnight Slate + Cerulean Blue
  static const PulseColors dark = PulseColors(
    canvas: Color(0xFF0F141A),
    surface: Color(0xFF161D26),
    surfaceRaised: Color(0xFF1E2733),
    surfaceSunken: Color(0xFF0A0E13),
    surfaceChecker: Color(0xFF121820),
    borderHairline: Color(0xFF283342),
    borderSubtleHover: Color(0xFF3A495E),
    borderStrong: Color(0xFF6B7D94),
    inkPrimary: Color(0xFFF1F5F9),
    inkSecondary: Color(0xFFCBD5E1),
    inkMuted: Color(0xFF94A3B8),
    inkInverse: Color(0xFF0B1017),
    accentPrimary: Color(0xFF58A6FF),
    accentHover: Color(0xFF79B8FF),
    accentPressed: Color(0xFF388BFD),
    accentTint: Color(0xFF13233A),
    accentBorder: Color(0xFF264D80),
    accentText: Color(0xFF79B8FF),
    success: Color(0xFF6AC496),
    successText: Color(0xFF78CFA2),
    successTint: Color(0xFF14261D),
    successBorder: Color(0xFF2A523D),
    warning: Color(0xFFE6AF55),
    warningText: Color(0xFFEDBA66),
    warningTint: Color(0xFF291F11),
    warningBorder: Color(0xFF5A4420),
    error: Color(0xFFF07F8E),
    errorText: Color(0xFFF593A0),
    errorTint: Color(0xFF2C161A),
    errorBorder: Color(0xFF662E37),
    info: Color(0xFFB3BFC6),
    infoText: Color(0xFFC2CDD3),
    infoTint: Color(0xFF1B2125),
    infoBorder: Color(0xFF3A454C),
  );

  @override
  PulseColors copyWith({
    Color? canvas,
    Color? surface,
    Color? surfaceRaised,
    Color? surfaceSunken,
    Color? surfaceChecker,
    Color? borderHairline,
    Color? borderSubtleHover,
    Color? borderStrong,
    Color? inkPrimary,
    Color? inkSecondary,
    Color? inkMuted,
    Color? inkInverse,
    Color? accentPrimary,
    Color? accentHover,
    Color? accentPressed,
    Color? accentTint,
    Color? accentBorder,
    Color? accentText,
    Color? success,
    Color? successText,
    Color? successTint,
    Color? successBorder,
    Color? warning,
    Color? warningText,
    Color? warningTint,
    Color? warningBorder,
    Color? error,
    Color? errorText,
    Color? errorTint,
    Color? errorBorder,
    Color? info,
    Color? infoText,
    Color? infoTint,
    Color? infoBorder,
  }) {
    return PulseColors(
      canvas: canvas ?? this.canvas,
      surface: surface ?? this.surface,
      surfaceRaised: surfaceRaised ?? this.surfaceRaised,
      surfaceSunken: surfaceSunken ?? this.surfaceSunken,
      surfaceChecker: surfaceChecker ?? this.surfaceChecker,
      borderHairline: borderHairline ?? this.borderHairline,
      borderSubtleHover: borderSubtleHover ?? this.borderSubtleHover,
      borderStrong: borderStrong ?? this.borderStrong,
      inkPrimary: inkPrimary ?? this.inkPrimary,
      inkSecondary: inkSecondary ?? this.inkSecondary,
      inkMuted: inkMuted ?? this.inkMuted,
      inkInverse: inkInverse ?? this.inkInverse,
      accentPrimary: accentPrimary ?? this.accentPrimary,
      accentHover: accentHover ?? this.accentHover,
      accentPressed: accentPressed ?? this.accentPressed,
      accentTint: accentTint ?? this.accentTint,
      accentBorder: accentBorder ?? this.accentBorder,
      accentText: accentText ?? this.accentText,
      success: success ?? this.success,
      successText: successText ?? this.successText,
      successTint: successTint ?? this.successTint,
      successBorder: successBorder ?? this.successBorder,
      warning: warning ?? this.warning,
      warningText: warningText ?? this.warningText,
      warningTint: warningTint ?? this.warningTint,
      warningBorder: warningBorder ?? this.warningBorder,
      error: error ?? this.error,
      errorText: errorText ?? this.errorText,
      errorTint: errorTint ?? this.errorTint,
      errorBorder: errorBorder ?? this.errorBorder,
      info: info ?? this.info,
      infoText: infoText ?? this.infoText,
      infoTint: infoTint ?? this.infoTint,
      infoBorder: infoBorder ?? this.infoBorder,
    );
  }

  @override
  PulseColors lerp(covariant PulseColors? other, double t) {
    if (other is! PulseColors) return this;
    Color l(Color a, Color b) => Color.lerp(a, b, t)!;
    return PulseColors(
      canvas: l(canvas, other.canvas),
      surface: l(surface, other.surface),
      surfaceRaised: l(surfaceRaised, other.surfaceRaised),
      surfaceSunken: l(surfaceSunken, other.surfaceSunken),
      surfaceChecker: l(surfaceChecker, other.surfaceChecker),
      borderHairline: l(borderHairline, other.borderHairline),
      borderSubtleHover: l(borderSubtleHover, other.borderSubtleHover),
      borderStrong: l(borderStrong, other.borderStrong),
      inkPrimary: l(inkPrimary, other.inkPrimary),
      inkSecondary: l(inkSecondary, other.inkSecondary),
      inkMuted: l(inkMuted, other.inkMuted),
      inkInverse: l(inkInverse, other.inkInverse),
      accentPrimary: l(accentPrimary, other.accentPrimary),
      accentHover: l(accentHover, other.accentHover),
      accentPressed: l(accentPressed, other.accentPressed),
      accentTint: l(accentTint, other.accentTint),
      accentBorder: l(accentBorder, other.accentBorder),
      accentText: l(accentText, other.accentText),
      success: l(success, other.success),
      successText: l(successText, other.successText),
      successTint: l(successTint, other.successTint),
      successBorder: l(successBorder, other.successBorder),
      warning: l(warning, other.warning),
      warningText: l(warningText, other.warningText),
      warningTint: l(warningTint, other.warningTint),
      warningBorder: l(warningBorder, other.warningBorder),
      error: l(error, other.error),
      errorText: l(errorText, other.errorText),
      errorTint: l(errorTint, other.errorTint),
      errorBorder: l(errorBorder, other.errorBorder),
      info: l(info, other.info),
      infoText: l(infoText, other.infoText),
      infoTint: l(infoTint, other.infoTint),
      infoBorder: l(infoBorder, other.infoBorder),
    );
  }
}

extension PulseColorsContext on BuildContext {
  PulseColors get colors => Theme.of(this).extension<PulseColors>()!;
}

abstract final class AppSpacing {
  static const double s4 = 4;
  static const double s8 = 8;
  static const double s12 = 12;
  static const double s16 = 16;
  static const double s20 = 20;
  static const double s24 = 24;
  static const double s32 = 32;
  static const double s40 = 40;
  static const double s48 = 48;
  static const double s64 = 64;
  static const double maxContentWidth = 680;
}

abstract final class AppBreakpoints {
  static const double compactNarrow = 520;
  static const double medium = 600;
  static const double expanded = 900;
}

abstract final class AppRadius {
  static const double xs = 4;
  static const double sm = 8;
  static const double md = 10;
  static const double lg = 16;
  static const double full = 999;

  static final BorderRadius card = BorderRadius.circular(lg);
  static final BorderRadius control = BorderRadius.circular(md);
  static final BorderRadius stage = BorderRadius.circular(sm);
  static final BorderRadius tag = BorderRadius.circular(xs);
}

abstract final class AppDurations {
  static const Duration press = Duration(milliseconds: 100);
  static const Duration focus = Duration(milliseconds: 120);
  static const Duration hover = Duration(milliseconds: 150);
  static const Duration segment = Duration(milliseconds: 180);
  static const Duration alert = Duration(milliseconds: 180);
  static const Duration reveal = Duration(milliseconds: 240);
  static const Duration sweep = Duration(milliseconds: 1600);
  static const Duration pasteConfirm = Duration(milliseconds: 1200);
  static const Duration saveConfirm = Duration(milliseconds: 1800);
  static const Curve standard = Cubic(0.2, 0.0, 0.0, 1.0);
  static const Curve sweepCurve = Cubic(0.4, 0.0, 0.2, 1.0);
}

abstract final class AppShadows {
  static const List<BoxShadow> cardLight = [
    BoxShadow(color: Color(0x0A0F172A), offset: Offset(0, 1), blurRadius: 2),
    BoxShadow(
      color: Color(0x0F0F172A),
      offset: Offset(0, 8),
      blurRadius: 24,
      spreadRadius: -12,
    ),
  ];

  static const List<BoxShadow> raisedLight = [
    BoxShadow(color: Color(0x140F172A), offset: Offset(0, 1), blurRadius: 3),
    BoxShadow(
      color: Color(0x0D0F172A),
      offset: Offset(0, 2),
      blurRadius: 6,
      spreadRadius: -2,
    ),
  ];

  static const List<BoxShadow> raisedDark = [
    BoxShadow(color: Color(0x5C000000), offset: Offset(0, 2), blurRadius: 8),
  ];
}

abstract final class AppTypography {
  static TextStyle hero(PulseColors c, {required bool isMobile}) =>
      GoogleFonts.spaceGrotesk(
        fontSize: isMobile ? 31 : 40,
        fontWeight: FontWeight.w700,
        height: 1.08,
        letterSpacing: isMobile ? -0.9 : -1.2,
        color: c.inkPrimary,
      );

  static TextStyle wordmark(PulseColors c, {required bool isMobile}) =>
      GoogleFonts.spaceGrotesk(
        fontSize: isMobile ? 17 : 18,
        fontWeight: FontWeight.w700,
        height: 1.1,
        letterSpacing: -0.5,
        color: c.inkPrimary,
      );

  static TextStyle sectionTitle(PulseColors c, {required bool isMobile}) =>
      GoogleFonts.spaceGrotesk(
        fontSize: isMobile ? 17 : 18,
        fontWeight: FontWeight.w600,
        height: 1.25,
        letterSpacing: -0.35,
        color: c.inkPrimary,
      );

  static TextStyle bodyLead(PulseColors c, {required bool isMobile}) =>
      GoogleFonts.dmSans(
        fontSize: isMobile ? 15 : 16,
        fontWeight: FontWeight.w400,
        height: 1.5,
        letterSpacing: -0.08,
        color: c.inkSecondary,
      );

  static TextStyle body(PulseColors c, {Color? color, double fontSize = 15}) =>
      GoogleFonts.dmSans(
        fontSize: fontSize,
        fontWeight: FontWeight.w400,
        height: 1.5,
        color: color ?? c.inkSecondary,
      );

  static TextStyle labelButton(
    PulseColors c, {
    Color? color,
    bool isMobile = false,
  }) => GoogleFonts.dmSans(
    fontSize: isMobile ? 15 : 14,
    fontWeight: FontWeight.w600,
    height: 1.15,
    letterSpacing: -0.07,
    color: color ?? c.inkPrimary,
  );

  static TextStyle labelControl(
    PulseColors c, {
    Color? color,
    FontWeight weight = FontWeight.w500,
  }) => GoogleFonts.dmSans(
    fontSize: 13,
    fontWeight: weight,
    height: 1.25,
    color: color ?? c.inkSecondary,
  );

  static TextStyle caption(PulseColors c, {Color? color}) => GoogleFonts.dmSans(
    fontSize: 12,
    fontWeight: FontWeight.w400,
    height: 1.4,
    letterSpacing: 0.06,
    color: color ?? c.inkMuted,
  );

  static TextStyle metaMono(PulseColors c, {Color? color}) =>
      GoogleFonts.jetBrainsMono(
        fontSize: 12,
        fontWeight: FontWeight.w400,
        height: 1.3,
        letterSpacing: 0.12,
        color: color ?? c.inkSecondary,
        fontFeatures: const [FontFeature.tabularFigures()],
      );

  static TextStyle microTag(PulseColors c, {Color? color}) =>
      GoogleFonts.jetBrainsMono(
        fontSize: 11,
        fontWeight: FontWeight.w500,
        height: 1.1,
        letterSpacing: 0.44,
        color: color ?? c.inkSecondary,
        fontFeatures: const [FontFeature.tabularFigures()],
      );

  static TextTheme textTheme(PulseColors c) {
    final base = GoogleFonts.dmSansTextTheme();
    return base.copyWith(
      headlineSmall: GoogleFonts.spaceGrotesk(
        fontSize: 18,
        fontWeight: FontWeight.w600,
        height: 1.25,
        letterSpacing: -0.35,
        color: c.inkPrimary,
      ),
      bodyLarge: GoogleFonts.dmSans(
        fontSize: 16,
        fontWeight: FontWeight.w400,
        height: 1.5,
        letterSpacing: -0.08,
        color: c.inkSecondary,
      ),
      bodyMedium: GoogleFonts.dmSans(
        fontSize: 15,
        fontWeight: FontWeight.w400,
        height: 1.5,
        color: c.inkPrimary,
      ),
      bodySmall: GoogleFonts.dmSans(
        fontSize: 12,
        fontWeight: FontWeight.w400,
        height: 1.4,
        letterSpacing: 0.06,
        color: c.inkMuted,
      ),
      labelLarge: GoogleFonts.dmSans(
        fontSize: 14,
        fontWeight: FontWeight.w600,
        height: 1.15,
        letterSpacing: -0.07,
        color: c.inkPrimary,
      ),
      labelMedium: GoogleFonts.dmSans(
        fontSize: 13,
        fontWeight: FontWeight.w500,
        height: 1.25,
        color: c.inkSecondary,
      ),
    );
  }
}

abstract final class AppTheme {
  static ThemeData get light => _build(Brightness.light, PulseColors.light);
  static ThemeData get dark => _build(Brightness.dark, PulseColors.dark);

  static SystemUiOverlayStyle overlayFor(Brightness brightness) {
    final isDark = brightness == Brightness.dark;
    return SystemUiOverlayStyle(
      statusBarColor: Colors.transparent,
      systemNavigationBarColor: Colors.transparent,
      statusBarIconBrightness: isDark ? Brightness.light : Brightness.dark,
      systemNavigationBarIconBrightness: isDark
          ? Brightness.light
          : Brightness.dark,
    );
  }

  static ThemeData _build(Brightness brightness, PulseColors c) {
    final scheme = ColorScheme(
      brightness: brightness,
      primary: c.accentPrimary,
      onPrimary: c.inkInverse,
      secondary: c.inkPrimary,
      onSecondary: c.surface,
      error: c.error,
      onError: brightness == Brightness.light ? c.inkInverse : c.canvas,
      surface: c.surface,
      onSurface: c.inkPrimary,
      surfaceContainerHighest: c.surfaceSunken,
      onSurfaceVariant: c.inkSecondary,
      outline: c.borderStrong,
      outlineVariant: c.borderHairline,
    );

    return ThemeData(
      useMaterial3: true,
      brightness: brightness,
      colorScheme: scheme,
      scaffoldBackgroundColor: c.canvas,
      canvasColor: c.canvas,
      splashFactory: NoSplash.splashFactory,
      highlightColor: Colors.transparent,
      textTheme: AppTypography.textTheme(c),
      extensions: [c],
      dividerTheme: DividerThemeData(
        color: c.borderHairline,
        thickness: 1,
        space: 1,
      ),
      cardTheme: CardThemeData(
        color: c.surface,
        elevation: 0,
        surfaceTintColor: Colors.transparent,
        margin: EdgeInsets.zero,
        shape: RoundedRectangleBorder(
          borderRadius: AppRadius.card,
          side: BorderSide(color: c.borderHairline),
        ),
      ),
      textSelectionTheme: TextSelectionThemeData(
        cursorColor: c.inkPrimary,
        selectionColor: c.accentTint,
        selectionHandleColor: c.accentPrimary,
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: ButtonStyle(
          minimumSize: const WidgetStatePropertyAll(Size(0, 48)),
          padding: const WidgetStatePropertyAll(
            EdgeInsets.symmetric(horizontal: 20),
          ),
          elevation: const WidgetStatePropertyAll(0),
          shape: WidgetStatePropertyAll(
            RoundedRectangleBorder(borderRadius: AppRadius.control),
          ),
          backgroundColor: WidgetStateProperty.resolveWith((states) {
            if (states.contains(WidgetState.disabled)) return c.surfaceSunken;
            if (states.contains(WidgetState.pressed)) return c.accentPressed;
            if (states.contains(WidgetState.hovered)) return c.accentHover;
            return c.accentPrimary;
          }),
          foregroundColor: WidgetStateProperty.resolveWith((states) {
            if (states.contains(WidgetState.disabled)) return c.inkMuted;
            return c.inkInverse;
          }),
          overlayColor: const WidgetStatePropertyAll(Colors.transparent),
          textStyle: WidgetStatePropertyAll(
            GoogleFonts.dmSans(
              fontSize: 14,
              fontWeight: FontWeight.w600,
              letterSpacing: -0.07,
            ),
          ),
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: ButtonStyle(
          minimumSize: const WidgetStatePropertyAll(Size(0, 48)),
          padding: const WidgetStatePropertyAll(
            EdgeInsets.symmetric(horizontal: 16),
          ),
          elevation: const WidgetStatePropertyAll(0),
          backgroundColor: WidgetStateProperty.resolveWith((states) {
            if (states.contains(WidgetState.pressed)) return c.surfaceSunken;
            if (states.contains(WidgetState.hovered)) return c.surfaceSunken;
            return c.surface;
          }),
          foregroundColor: WidgetStatePropertyAll(c.inkPrimary),
          side: WidgetStateProperty.resolveWith((states) {
            if (states.contains(WidgetState.focused)) {
              return BorderSide(color: c.inkPrimary, width: 2);
            }
            return BorderSide(color: c.borderStrong);
          }),
          overlayColor: const WidgetStatePropertyAll(Colors.transparent),
          shape: WidgetStatePropertyAll(
            RoundedRectangleBorder(borderRadius: AppRadius.control),
          ),
        ),
      ),
      textButtonTheme: TextButtonThemeData(
        style: ButtonStyle(
          foregroundColor: WidgetStateProperty.resolveWith((states) {
            if (states.contains(WidgetState.disabled)) return c.inkMuted;
            return c.accentText;
          }),
          overlayColor: const WidgetStatePropertyAll(Colors.transparent),
          padding: const WidgetStatePropertyAll(
            EdgeInsets.symmetric(horizontal: 8, vertical: 8),
          ),
          minimumSize: const WidgetStatePropertyAll(Size(0, 40)),
        ),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: c.surface,
        hintStyle: GoogleFonts.dmSans(fontSize: 15, color: c.inkMuted),
        contentPadding: const EdgeInsets.symmetric(
          horizontal: 14,
          vertical: 14,
        ),
        border: OutlineInputBorder(
          borderRadius: AppRadius.control,
          borderSide: BorderSide(color: c.borderHairline),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: AppRadius.control,
          borderSide: BorderSide(color: c.borderHairline),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: AppRadius.control,
          borderSide: BorderSide(color: c.inkPrimary, width: 1.5),
        ),
        errorBorder: OutlineInputBorder(
          borderRadius: AppRadius.control,
          borderSide: BorderSide(color: c.error, width: 1.5),
        ),
        focusedErrorBorder: OutlineInputBorder(
          borderRadius: AppRadius.control,
          borderSide: BorderSide(color: c.error, width: 2),
        ),
      ),
      tooltipTheme: TooltipThemeData(
        decoration: BoxDecoration(
          color: c.inkPrimary,
          borderRadius: AppRadius.tag,
        ),
        textStyle: GoogleFonts.dmSans(
          fontSize: 12,
          fontWeight: FontWeight.w500,
          color: c.canvas,
        ),
      ),
      scrollbarTheme: ScrollbarThemeData(
        thickness: const WidgetStatePropertyAll(6),
        radius: const Radius.circular(AppRadius.xs),
        thumbColor: WidgetStatePropertyAll(c.borderSubtleHover),
      ),
      bottomSheetTheme: BottomSheetThemeData(
        backgroundColor: c.surface,
        surfaceTintColor: Colors.transparent,
        shape: const RoundedRectangleBorder(
          borderRadius: BorderRadius.vertical(
            top: Radius.circular(AppRadius.lg),
          ),
        ),
      ),
      snackBarTheme: SnackBarThemeData(
        behavior: SnackBarBehavior.floating,
        backgroundColor: c.inkPrimary,
        contentTextStyle: GoogleFonts.dmSans(
          fontSize: 13,
          fontWeight: FontWeight.w500,
          color: c.canvas,
        ),
        shape: RoundedRectangleBorder(borderRadius: AppRadius.control),
      ),
    );
  }
}
