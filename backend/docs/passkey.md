# Passkey login

Passkey (WebAuthn) login is a passwordless alternative sign-in method layered
on top of the existing single-passcode auth. It does **not** replace the
passcode — the passcode always remains available, even if every passkey is
deleted.

## Environment variables

| Var | Meaning | Default |
|-----|---------|---------|
| `PASSKEY_RPID` | The WebAuthn "relying party ID" — must equal the hostname the browser page runs on. No scheme, no port. | `localhost` |
| `PASSKEY_ORIGIN` | The exact scheme+host(+port) the browser reports as its origin. Comma-separate for multiple allowed origins. | `http://localhost:3000` |

Both are consumed in `backend/handlers/passkey.go` (`InitPasskey`) and set via
`backend/docker-compose.yml` / root `docker-compose.yml`.

## RPID / origin semantics

A WebAuthn credential is cryptographically bound to the origin that was
active in the browser when `navigator.credentials.create()` /
`.get()` ran. Because of this:

- `PASSKEY_RPID` / `PASSKEY_ORIGIN` must match the **frontend** host — the
  domain the user's browser is actually pointed at — never the backend/API
  host. The backend only verifies the browser's claim; it doesn't need to
  share a domain with it.
- If the frontend's public domain changes, these two vars must be updated to
  match. The backend's own domain can change independently with no effect on
  passkeys.
- A mismatch causes the WebAuthn ceremony to fail outright (rejected by the
  browser or by server-side origin validation) — there's no silent partial
  failure.

## Production values for this deployment

```
PASSKEY_RPID=server.b-bsw.com
PASSKEY_ORIGIN=https://server.b-bsw.com
```

`server.b-bsw.com` is the **frontend** domain. `api-monitor.b-bsw.com` (the
backend/API domain) is irrelevant to this config.

## Local development

Local `.env` / `backend/.env` stay on `localhost` / `http://localhost:3000`
(the defaults) — do not change them. The production values above apply only
to the actual deployed server's environment, managed outside this repo
checkout.

## How registration works

1. User must already be logged in (via passcode, or an existing passkey).
2. On the Settings page, the user types a name for the new passkey (e.g.
   "MacBook Touch ID") — names are always user-chosen, never auto-generated,
   so the passkey list stays meaningful.
3. The browser runs a WebAuthn creation ceremony (Touch ID / Face ID /
   security key / platform authenticator).
4. The backend verifies the response and stores the credential under that
   name in `data/passkeys.json`.

## How login works

The login page offers "Sign in with passkey" whenever at least one passkey
is registered. This is a discoverable (passwordless) login — the browser
prompts for any registered passkey with no username needed, since this app
has a single shared identity. The backend verifies the assertion against all
stored credentials and issues the same 12-hour JWT that passcode login
issues.

## Managing passkeys

The Settings page lists every registered passkey (name + registration date)
and lets you delete any of them individually. Deletion is immediate and has
no undo. Deleting all passkeys is safe in this app — passcode login always
remains available as a fallback, unlike apps where a passkey might be the
only credential.

## Safety / limitations notes

- **Single shared identity, not per-user.** Every passkey unlocks the same
  one dashboard account — there's no concept of separate user accounts here,
  matching the app's existing single-passcode model.
- The passkey list exposes only metadata (name, ID, creation date) — never
  public keys or other raw credential material.
- Credentials that existed before this management feature was added (if any)
  show as `"Passkey (unnamed)"` with a `createdAt` of migration time, not
  their true original registration time — the old on-disk format didn't
  record either.
- In-flight registration/login ceremonies are held in server memory only
  (not persisted across restarts) and are cleaned up ~5 minutes after they're
  started if never finished. Restarting the backend mid-ceremony requires the
  user to retry.
- CORS is currently wide-open (`AllowAllOrigins=true` in `main.go`),
  independent of passkeys — this is a pre-existing gap, not something this
  feature introduces or fixes. WebAuthn's own origin binding (`RPOrigins`) is
  what actually protects the ceremony regardless of CORS policy, so this
  isn't a passkey-specific vulnerability, but it's worth tightening in a
  future pass.
