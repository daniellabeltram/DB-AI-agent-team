# When (not) to wrap the PWA natively

Sources (read 2026-11-30): https://capacitorjs.com/docs/ · https://ionic.io/blog/how-capacitor-works-2 · https://developer.apple.com/app-store/review/guidelines/

- **Capacitor** is "a cross-platform native runtime" that runs a web app inside a native **WebView**, with a **native bridge** to plugins (Camera, Share, push…). The output is a real Xcode project and an Android (Gradle) project.
- **Apple App Review 4.2 Minimum Functionality:** "Your app should include features, content, and UI that elevate it beyond a repackaged website." **4.2.2:** apps "shouldn't primarily be marketing materials, advertisements, web clippings, content aggregators, or a collection of links." A thin wrapper around the booking site risks rejection.
- **Decision D-001: PWA only in v1.** Reconsider native only for App Store discoverability, reliable push without a Home Screen install, or native-only features. If we do, add real native value first.
- Payments stay on Stripe's hosted page in any case (D-007). Before any native release, read the App Store payment rules (guideline section 3.1) for services delivered outside the app. This note doesn't cover them, because that section wasn't researched.
