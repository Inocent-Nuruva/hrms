# Umoja HRMS brand assets

`source/` holds the supplied artwork. Every icon, logo and splash image in the
web, desktop and mobile apps is made from it:

```bash
npm run brand:assets
```

The generated files are committed, so builds and CI do not run this. Run it only
after changing a file in `source/`, then commit both.

| Used for | Files |
| --- | --- |
| Browser tab, installed web app | `public/favicon.*`, `public/icon*.png`, `public/apple-icon.png`, `public/badge-96.png`, `src/app/manifest.ts` |
| Full logo | `public/logo.svg` (light), `public/logo-dark.svg` (dark) |
| Link previews | `public/assets/hrms-sharing.png` |
| Logo and loader inside the web app | `src/components/umoja-mark.tsx`, `src/components/app-brand-name.tsx` |
| Windows app, shortcuts, installer, splash | `desktop/icon.*`, `desktop/splash*` |
| Android and iOS icons and splash | `android/assets/images/*icon*.png`, `android/app.json` |
| iOS native project | `android/ios/HRMS/Images.xcassets`, `android/ios/HRMS/SplashScreen.storyboard` |
| Logo inside the mobile app | `android/src/components/ui/umoja-logo.tsx` |

Colours: indigo `#4546A5` with `#8889DB` on light backgrounds; white with
`#B9BAF0` on dark or indigo backgrounds; `#14152E` behind dark splash screens.

The product name is set in `src/lib/brand.ts`, which lists the few files that
need the same change. "Umoja" is weight 800 and "HRMS" is normal weight.

Never change these when rebranding, or installed apps and sign-ins break: the
desktop `appId`, the mobile bundle and package ids, the `hrms` URL scheme, and
the backend's JWT issuer and audience.
