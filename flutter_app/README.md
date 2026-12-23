# PulseGIF Flutter Client

Web and Android client for PulseGIF. See the [root README](../README.md) for the live app, APK link, architecture overview, and deployment instructions.

## Local Checks & Builds

```bash
flutter pub get
dart format --output=none --set-exit-if-changed lib test
flutter analyze
flutter test
flutter build web --release
```
