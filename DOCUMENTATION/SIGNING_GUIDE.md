# Release Signing Guide

Never commit keystores or passwords to Git.

## 1. Generate Upload Keystore
```bash
keytool -genkey -v -keystore upload-keystore.jks -keyalg RSA -keysize 2048 -validity 10000 -alias upload
```

## 2. Configure `keystore.properties` (outside repo or gitignored)
```properties
storeFile=/path/to/upload-keystore.jks
storePassword=YOUR_STORE_PASSWORD
keyAlias=upload
keyPassword=YOUR_KEY_PASSWORD
```

## 3. Build Signed AAB
```bash
cd android
./gradlew bundleRelease
```
