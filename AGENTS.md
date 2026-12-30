# Project Rules — My Piano Tutor

## Git Branches & Release Versioning Rule (MANDATORY)
1. **Development branch:** All active feature work and fixes happen on **`dev`** (never commit directly to `main`).
2. **Production deploy (`main`):** Only merge `dev` -> `main` when approved by the user.
3. **Every deployed version MUST generate a SemVer version & Git tag:**
   - Before merging `dev` into `main` for a production deploy, bump `"version"` in `package.json` following SemVer (`MAJOR.MINOR.PATCH`).
   - Create an annotated Git tag matching `v<version>` (e.g., `git tag -a v0.2.0 -m "Release v0.2.0: ..."`), and push both `main` and tags (`git push origin main --tags`).
   - The GitHub Actions workflow `.github/workflows/pipeline.yml` also verifies/creates the `v<version>` tag on `main` automatically if not yet present.

## Hardware & UX Targets
- Primary user: 10-year-old autistic (Level 1) pianist using **Revas KB-330 (61 keys, `C2–C7`, USB-MIDI)** with an **Android Tablet or Phone in landscape orientation**.
- All primary touch buttons must be at least **`44px` tall** (`min-h-[44px]`), zero punitive buzzers/red flashes on error, and Zen mode must disable all particles and fireworks.
