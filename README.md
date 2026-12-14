# Koios app

The Vue app runs on the web and in Capacitor on iOS. Use Node 24 and pnpm 10.26.2.
Initialize submodules before installing. The protobuf compiler and TypeScript
tools come from the root lockfile.

```sh
git submodule update --init --recursive
pnpm install --frozen-lockfile
pnpm dev
```

Vite uses port 5173. Local targets are `VITE_API_ORIGIN` (localhost:8787),
`VITE_AUTH_ORIGIN` (localhost:3000), `VITE_PROVISIONING_ORIGIN` (localhost:8788)
and `VITE_OAUTH_CLIENT_ID` (koios-local). Register the development callback
`http://localhost:5173/login/callback`. A phone needs reachable LAN origins.
Use isolated data and separate dev credentials on every backend. The development
banner identifies the target. Only `VITE_USE_PRODUCTION=true` selects production
in development. Never commit local settings or credentials.

```text
Vue / iOS ── OAuth ── auth
    ├── device-api ── D1, Matrx renderer ── R2 catalog and previews
    │       ├── Tranquil store ── D1 playlists and private patterns
    │       └── SaaS IoT / VN ── devices and signed webhooks
    └── provisioning ── licenses
```

## Build and verification

Run `pnpm gen:openapi` in the renderer API, then in `../device-api`. From this
directory run `pnpm generate:api`, `pnpm build:native`, `pnpm typecheck` and
`pnpm lint`. Review the generated API and icon diffs. Install the test browser
with `pnpm exec playwright install chromium` and run
`pnpm exec playwright test tests/boot.spec.mjs`. The tests block external traffic.
CI uses the public protobuf submodule and the deployed merged schema at
`https://api.koiosdigital.net/openapi.json`. Deploy contract changes before
pushing the app types that depend on them.

`pnpm build:web` creates `dist`. Set `ANALYZE=1` for an optional report outside
the artifact. `pnpm build:native` additionally creates `native-dist` for Capacitor
and OTA. `pnpm build` also syncs native plugins and pods. For live reload run
`CAP_DEV_HOST=<your-lan-ip> pnpm dev:ios` after the first native build. Run a
plain `pnpm build` again before archiving and check that no dev server is set.
The iOS vault migrates Preferences into device-only Keychain items. Web logins
are per tab. Android has no native project or vault implementation here.

## Signed releases

Native sync pins `ota-public.pem` for Koios Mobile. The matching signing key
ID is `3c9ed6d7-7bc5-4bac-b83c-7a4de3be381d`. Only the public SPKI PEM belongs
in this repository. Use `OTA_CHANNEL=staging` for signed-staging test builds.
Release builds use signed-production by default. Debug disables auto-sync.

The first supported iOS build is 54. When rotating keys, distribute a compatible
native build before switching signers. Set `OTA_PUBLIC_KEY` during sync and
override `OTA_SIGNING_KEY_ID` and `OTA_MIN_VERSION_CODE` in both environments.
Configure `UPDATE_AUTH_CLIENT_ID` and `UPDATE_AUTH_CLIENT_SECRET` as environment
secrets. Require reviewers for production.

Pushes only verify. Dispatch staging on main, test the signed bundle, verify a
failed boot rolls back, then dispatch production with that same staged bundle ID
and commit. The first production assignment is 5%. Expand or disable it through
App Updates after checking crash, login and device metrics. Keep legacy channels
separate. A native release is required before distributing this web bundle.

### Pairing capabilities

| Family | With an ESP provisioning console | Account |
| --- | --- | --- |
| Matrx, Lantern, Nemoto, Tranquil | Certificate and Wi-Fi | Claim |
| EINK | Certificate and Wi-Fi | LAN discovery |
| Clock, unknown families | Wi-Fi | LAN discovery |

Improv and devices without the console skip certificate setup and claiming.
The device negotiates session security independently. Test Wi-Fi, a cold restart,
LAN discovery and account visibility with each supported firmware before release.

In development the Performance panel records Tranquil live reads, response bytes,
command confirmations and LAN request timings. LAN request round trips and cloud
device confirmations measure different stages. Compare each transport separately.
