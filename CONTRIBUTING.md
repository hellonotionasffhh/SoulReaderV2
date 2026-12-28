# Contributing to Soul Reader

Thanks for your interest. Open an issue with your Android version, the app version, expected behavior and reproducible steps. Use public-domain or self-authored test documents; do not upload personal books, private notes, account details, signing keys or credentials.

For code changes, prefer a small focused pull request, describe what changed, and include the tests you ran. Keep the existing application identifier and local-data handling compatible unless a change explicitly requires migration.

Build with Gradle 8.9, JDK 17 or 21, and Android SDK 35. The project includes browser regression checks in `scripts/ui-smoke.cjs`; install playwright-core in a local test environment and specify a valid Chrome/Chromium executable. The emulator QA script requires separately built APK inputs.
