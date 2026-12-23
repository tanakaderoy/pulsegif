import 'package:flutter_test/flutter_test.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:pulse_gif/src/app.dart';

void main() {
  setUpAll(() {
    GoogleFonts.config.allowRuntimeFetching = false;
  });

  testWidgets('PulseGIF renders idle screen cleanly with no jargon', (
    tester,
  ) async {
    await tester.pumpWidget(const PulseGifApp());
    await tester.pump();

    expect(find.text('PulseGIF'), findsOneWidget);
    expect(find.text('Turn X GIFs into real loops.'), findsOneWidget);
    expect(find.text('Get GIF'), findsOneWidget);
    expect(find.text('Try example post'), findsOneWidget);
    expect(find.text('Original'), findsOneWidget);
    expect(find.text('Compact'), findsOneWidget);
    expect(find.text('Why does X save GIFs as MP4?'), findsOneWidget);
  });

  testWidgets('Empty submit shows friendly inline helper', (tester) async {
    await tester.pumpWidget(const PulseGifApp());
    await tester.pump();

    await tester.tap(find.text('Get GIF'));
    await tester.pump();

    expect(find.text('Paste an X post link to get started.'), findsOneWidget);
  });
}
