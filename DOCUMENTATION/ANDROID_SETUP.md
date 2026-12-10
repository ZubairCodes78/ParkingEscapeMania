# Android Setup Guide

## Requirements
- Android Studio Ladybug (2024.2+) or newer
- JDK 17
- Android SDK Platform 35 (`compileSdk = 35`, `targetSdk = 35`, `minSdk = 24`)
- Gradle 8.x

## Build Commands
- Debug APK: `./gradlew assembleDebug`
- Release APK: `./gradlew assembleRelease`
- Play Store AAB: `./gradlew bundleRelease`

## Install Debug APK
```bash
adb install -r app/build/outputs/apk/debug/app-debug.apk
```
