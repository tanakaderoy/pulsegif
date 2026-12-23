# Contributing to PulseGIF

Thanks for contributing! Keep changes focused, run lint and tests locally, and open a pull request against `main`.

## Pull Request Workflow

1. Create a feature branch from `main`.
2. Make small, structured commits following the gitmoji convention below.
3. Run all local checks before pushing:
   - **Backend:**
     ```bash
     npm ci
     npm run lint
     npm test
     ```
   - **Flutter:**
     ```bash
     cd flutter_app
     flutter pub get
     dart format --output=none --set-exit-if-changed lib test
     flutter analyze
     flutter test
     ```
4. Open a pull request against `main`. Both required CI checks must pass before merging:
   - `Backend Lint & Test`
   - `Flutter Lint, Format & Test`

## Gitmoji Commit Convention

Prefix commit messages with a matching gitmoji followed by a concise imperative summary:

| Emoji | When to use |
| --- | --- |
| `🎉` | Initial commit / project bootstrap |
| `✨` | New feature |
| `🐛` | Bug fix |
| `🎨` | UI, theme, icons, or visual styling |
| `📝` | Documentation updates |
| `✅` | Adding or updating tests |
| `👷` | CI/CD workflows and build checks |
| `🔧` | Configuration, ignore files, or tooling |
| `♻️` | Code refactoring without behavior change |
| `🔒` | Security or hardening fix |

## Copy & Design Rules

- User-facing UI copy and server error messages must stay jargon-free (enforced by the copy-audit test in `test/server.test.js`).
- Keep the Cobalt Blue palette tokens in `flutter_app/lib/src/theme/app_theme.dart` synchronized with `flutter_app/web/index.html`, `flutter_app/web/manifest.json`, and Android launcher resources.
