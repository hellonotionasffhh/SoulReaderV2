# Soul Reader

An independent Android reader for EPUB and PDF files, designed around a focused reading experience and a personal library.

**Development preview: v3.9.15** · Android 8.0+ (API 26) · [MIT License](LICENSE)

## Features

- Import and organize local EPUB and PDF documents.
- Browse a personal library and custom shelves.
- Adjust reading typography, spacing, appearance and page navigation.
- Search books, manage bookmarks and notes, and track reading progress.
- Review reading activity and set a daily reading goal.

The repository URL retains its earlier name for continuity; the source here is v3.9.15. This public source snapshot preserves the existing reader functionality from the v3.9.15 development branch. It is an early open-source release, not a production-ready claim. Narration and automatic summaries are not included in this revision.

## Build locally

Requirements: JDK 17 or 21, Gradle 8.9, Android SDK platform 35 and Android build tools.

```sh
gradle assembleDebug
```

The debug APK is created at `app/build/outputs/apk/debug/app-debug.apk`. It is for testing. It cannot replace a previously installed build signed with a different key. Back up your reading data before installing or changing builds.

A developer can build an unsigned release with `gradle assembleRelease`. Use your own signing key for distribution; the maintainer's original key is intentionally excluded.

## Status and maintenance

The project is maintained by [@hellonotionasffhh](https://github.com/hellonotionasffhh). Earlier iterations were developed and tested privately; this is a clean source-only public snapshot. It contains no historical APK binaries, private signing material, personal reading library, or bundled commercial books.

The source includes UI regression tests and an Android emulator QA script. The current environment did not have a working Android SDK or Chromium binary, so a fresh build and native device verification remain pending. See [release notes](CHANGELOG.md).

## Contributions

Bug reports and pull requests are welcome. Please see [CONTRIBUTING.md](CONTRIBUTING.md) for how to provide reproducible reports and test changes. If you suspect a security issue, do not include confidential information in a public issue.

## License

The original project source in this public repository is available under the [MIT License](LICENSE). Android and any external tools or dependencies retain their own respective licenses.
