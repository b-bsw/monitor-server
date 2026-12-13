# Settings API

All endpoints require the existing bearer token. The monitor shares settings across authenticated sessions. Passkeys, deployment secrets and fleet configuration keep their existing storage.

| Path | Methods | Example settings |
|---|---|---|
| `/api/settings/preferences` | GET, PUT | `{"expanded":["cpu"]}` |
| `/api/settings/dashboard/default` | GET, PUT, DELETE | `{"cards":[{"id":"cpu","span":4,"hidden":false}]}` |
| `/api/settings/dashboard/tv` | GET, PUT, DELETE | `{"cards":[{"id":"memory","span":6,"hidden":false}]}` |
| `/api/settings/tv` | GET, PUT | `{"nodes":["local","linux.lab"],"rotate":true,"interval_seconds":30}` |

GET returns `version`, `settings` and `source` (node, shared or builtin). Append `?node=linux.lab` to layouts or preferences to target one machine. Without a node, writes affect the shared profile. Node overrides inherit shared values when unset, then fall back to built-in defaults. An empty built-in card list represents the original layout. The TV rotation list is global.

PUT replaces the target scope. Send the version from GET, including 0 for a new scope. For example, a first write to preferences can send `{"version":0,"settings":{"expanded":["cpu"]}}`. DELETE resets a layout with a JSON body such as `{"version":1}`. A reset advances the version. All successful writes return the updated view. On HTTP 409 reload the latest version before editing again. Invalid requests return 400. The body limit is 64 KiB.

Card order follows array order. Card IDs must be unique and spans are 3, 4, 6, 8 or 12. Rotation intervals are 10, 15, 30, 60 or 120 seconds. The default is 30 seconds with rotation off. Enabling rotation requires a nonempty list of unique node IDs.

The existing notification API returns a top-level version. Include it alongside the existing flat settings fields on PUT for conflict protection. Older clients can still omit it. The independent watchdog continues to use its own environment configuration.
