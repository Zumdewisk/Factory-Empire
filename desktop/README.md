# Factory Empire distribution

## Windows (x64)

GitHub Actions runs **Build Factory Empire for Windows** on pushes to main and
on manual dispatch. Download the `Factory-Empire-Windows-x64` artifact, extract
it, and run `Factory-Empire-Windows-x64.exe`. No installer or administrator
permissions are required. The executable is unsigned.

To build locally on Windows with Node.js 22:

```sh
npm ci
npm ci --prefix desktop
npm run build:windows
```

The executable is written to `release/windows/`. For development, run
`npm run start:desktop` after installing the dependencies.

The Electron app loads the built files from its own resources under a secure,
stable custom origin. This keeps local saves in the same profile when the
portable executable is moved or replaced. It runs in local mode without
Firebase sign-in. Cloud accounts and cloud saves remain available on the
hosted web game. Transfer saves using the game's JSON export/import.

## ChromeOS

Deploy the root Vite build (`npm ci && npm run build`) from `dist/` on HTTPS.
Vite generates `manifest.json`, `sw.js` and the versioned precache from the
actual build, including both language pages, bundles and local artwork.
The manifest is injected into both HTML entry points automatically.

Open the deployed game in Chrome while online. Wait until the service worker
has installed, then choose Install in Chrome's address bar or menu. Open the
installed game and select Play locally if you do not have a signed-in session.
Local gameplay and saves do not require a connection. Initial installation,
sign-in, cloud synchronization and cloud-only saves require internet access.
ChromeOS administrator restrictions on installing a PWA still apply.
