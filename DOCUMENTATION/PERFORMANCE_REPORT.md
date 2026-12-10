# Performance Report

## Architecture & Low-End Android Optimizations
- **Bundle Size**: ~42 KB JS + ~3.8 KB CSS (~14 KB gzipped total) for fast startup.
- **Canvas 2D**: Offscreen static board caching (`staticCanvas`) eliminates per-frame grid redraws.
- **Adaptive Quality Profiles**: `low`, `balanced`, `high`, plus `auto` mode that monitors `deviceMemory`, `hardwareConcurrency`, and live frame times.
- **DPR Capping**: Capped at `1.25x` on low-end profiles to reduce fill-rate load on budget GPUs.
- **Memory**: Level cache capped at 24 levels; no remote assets or heavy frameworks.

## Limitations
- Live Android emulator/device FPS and memory profiling were not executed in this environment because JDK and Android SDK are not installed on the host machine.
