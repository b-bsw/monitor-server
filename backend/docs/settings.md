# Settings API

All endpoints require the existing bearer token. The monitor shares settings across authenticated sessions. Passkeys, deployment secrets and fleet configuration keep their existing storage.

| Path | Methods | Example settings |
|---|---|---|
| `/api/settings/preferences` | GET, PUT | `{"expanded":["cpu"]}` |
| `/api/settings/machines` | GET, PUT | `{"local_name":"Monitor Server","default_node":"lab.node.pve","local_target":"lab.lxc.104"}` |
| `/api/settings/dashboard/default` | GET, PUT, DELETE | `{"cards":[{"id":"cpu","span":4,"hidden":false}]}` |
| `/api/settings/dashboard/tv` | GET, PUT, DELETE | `{"cards":[{"id":"memory","span":6,"hidden":false}]}` |
| `/api/settings/tv` | GET, PUT | `{"nodes":["local","linux.lab"],"rotate":true,"interval_seconds":30}` |

GET returns `version`, `settings` and `source` (node, shared or builtin). Append `?node=linux.lab` to layouts or preferences to target one machine. Without a node, writes affect the shared profile. Node overrides inherit shared values when unset, then fall back to built-in defaults. An empty built-in card list represents the original layout. The TV rotation list is global.

PUT replaces the target scope. Send the version from GET, including 0 for a new scope. For example, a first write to preferences can send `{"version":0,"settings":{"expanded":["cpu"]}}`. DELETE resets a layout with a JSON body such as `{"version":1}`. A reset advances the version. All successful writes return the updated view. On HTTP 409 reload the latest version before editing again. Invalid requests return 400. The body limit is 64 KiB.

Card order follows array order. Card IDs must be unique and spans are 3, 4, 6, 8 or 12. Rotation intervals are 10, 15, 30, 60 or 120 seconds. The default is 30 seconds with rotation off. Enabling rotation requires a nonempty list of unique node IDs.

Machine settings are shared and reject a `node` query parameter. The defaults are `{"local_name":"","default_node":"local","local_target":""}`. The display name accepts up to 64 characters. Set `local_target` to a Proxmox node, VM or LXC ID to combine navigation entries. An empty string removes the link. This setting leaves telemetry and history IDs unchanged.

The existing notification API returns a top-level version. Include it alongside the existing flat settings fields on PUT for conflict protection. Older clients can still omit it.

## Tuya power monitoring

`GET /api/settings/power` returns `version`, `settings`, `has_key` and a copy of `settings.url` in `url`. Use that version for all writes and tests. The request limit is 16 KiB. The monitor session token authenticates these endpoints. Supply the separate Tuya bearer token in `access_key` on first setup or when changing the URL. Omit it to reuse the stored key for the same base URL.

Send `settings.url` for discovery, a test reading and saving. The HTTP or HTTPS base URL may include a port and path prefix. Credentials, queries and fragments are rejected. The client appends `/devices` or `/status/{device}` and does not follow redirects. Private destinations require `TUYA_ALLOW_PRIVATE=true`. Legacy settings without a URL pause polling until the operator configures the URL and key.

| Method | Path | Behavior |
|---|---|---|
| POST | `/api/settings/power/devices` | Test the token and list device IDs and names without saving. |
| POST | `/api/settings/power/test` | Read the selected DPS and return `raw` and `watts` without saving. |
| PUT | `/api/settings/power` | Save one assignment and enable or pause background collection. |
| DELETE | `/api/settings/power` | Send only `version` to stop collection and remove the key and assignment. Keep historical usage. |
| GET | `/api/power?node=local` | Read live watts, the last 60 seconds and energy totals. Returns `{"assigned":false}` for other nodes or a disabled plug. |
| GET | `/api/power/history?node=local` | Read 24 hours of minute averages for the assigned node. Sample timestamps use Unix milliseconds. |

The test and save endpoints accept a `settings` object like `{"url":"https://tuya.example.com","enabled":true,"node":"local","device":"plug-id","name":"Rack","dps":19,"divisor":10,"rate":null}`. The optional rate is in THB/kWh. Each measured interval uses the preceding reading for at most 2.5 seconds. Failed reads, longer gaps and restarts break the interval. Energy totals follow Bangkok calendar days and months.
