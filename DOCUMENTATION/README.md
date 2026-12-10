# Parking Escape Mania

A lightweight, offline-first, low-end Android optimized car parking escape puzzle game.

## Technologies
- **Frontend**: Vite, TypeScript, HTML5 Canvas 2D, Plain CSS, Web Audio API
- **Android**: Native Kotlin, Android WebView (`WebViewAssetLoader`), Google Mobile Ads SDK, Google UMP Consent SDK

## Game Modes & Skins
1. **Classic Parking Escape**: Luxury Garage (Free), Toy Cars (300c / Ad)
2. **Traffic Jam**: City Traffic (Free), Night Highway (300c / Ad)
3. **Mystery Parking**: Royal Garage (Free), Galaxy Parking (300c / Ad)
4. **Time Rush**: Arcade Neon (Free), Gold Rush (300c / Ad)

## Build Instructions
```bash
cd game-frontend
npm install
npm run build
```
Copy `game-frontend/dist/*` to `android/app/src/main/assets/www/`, then build with Gradle:
```bash
cd android
./gradlew assembleDebug
./gradlew bundleRelease
```
