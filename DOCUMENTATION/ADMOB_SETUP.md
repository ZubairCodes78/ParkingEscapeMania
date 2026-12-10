# AdMob Setup Guide

The project is pre-configured with **Google Official Test Ad Unit IDs** in `android/app/build.gradle.kts`.

## Values to Replace Before Publishing
In `android/app/build.gradle.kts`:
- `admob_app_id`: Replace `ca-app-pub-3940256099942544~3347511713` with your AdMob App ID.
- `admob_banner_id`: Replace `ca-app-pub-3940256099942544/6300978111` with your Banner Ad Unit ID.
- `admob_interstitial_id`: Replace `ca-app-pub-3940256099942544/1033173712` with your Interstitial Ad Unit ID.
- `admob_rewarded_id`: Replace `ca-app-pub-3940256099942544/5224354917` with your Rewarded Ad Unit ID.

## Consent (UMP)
`MainActivity.kt` integrates `com.google.android.ump:user-messaging-platform:3.1.0` to request consent before initializing `MobileAds`.
