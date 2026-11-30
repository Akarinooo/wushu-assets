# Sync API (phone ↔ Apps Script)

One endpoint: the Apps Script web app URL. Every call is `POST` with header `Content-Type: text/plain;charset=utf-8` (avoids a CORS preflight; Apps Script answers with a redirect that `fetch` follows). Body is JSON. The response is always JSON (never an HTML error page).

## Request
```
{ "key": "<api key>", "action": "ping" | "pull" | "sync" | "photo" | "export",
  "client": "wushu-assets/<version>",
  "ops": [ op, ... ],        // sync only, in outbox order
  "photo_id": "..." }        // photo only
```
Op = `{op_id, at, by, op, data}` exactly as in docs/DOMAIN_API.md. A `photo.add` op travels as `data: {photo: {...}, jpeg_base64: "<base64, no data: prefix>"}`; send photo ops one per request. Other ops in batches of up to 50.

## Response
Success: `{ "ok": true, "server_time": ISO, ... }`
- `ping` → nothing else.
- `pull` → `snapshot`.
- `sync` → `results: [{op_id, ok, reason, warning, duplicate}]` (same order as sent) and `snapshot` (after applying).
- `photo` → `photo: {mime: "image/jpeg", base64}`.
- `export` → `file_url`, `changes: {added, removed, changed}` (task 7).

Failure: `{ "ok": false, "code": "bad_key" | "bad_request" | "busy" | "error", "reason": "plain English" }`. `busy` = could not get the lock in 20 s; the client retries later.

## Server rules
- Ops are applied in order with `Domain.validateOp`/`Domain.applyOp` using the server's current time as `now`.
- Each op_id is processed once. The Log tab stores the op_id and its result; a repeated op_id returns the stored result with `duplicate: true` and changes nothing.
- A rejected op is logged and returned with `ok: false, reason`; later ops in the same batch still run.
- `photo.add`: server saves the JPEG to the photos folder, sets `photo.drive_file_id`, then applies the op. The base64 is never written to the Log.
- `photo.remove`: after the op is applied, the photo's Drive file is moved to the Drive bin (restorable for 30 days). A file already gone gives the warning "Photo file was already gone." and the op still succeeds.
- Snapshot = every table plus `settings` (with `reserved_tags` as an array). All values are strings or numbers as stored; dates stay `YYYY-MM-DD` strings and timestamps ISO strings.

## Client rules
- Ops are validated locally first (`Domain.validateOp` on the local snapshot) so the user sees errors at once; valid ops go to the outbox.
- Local snapshot = last server snapshot with outbox ops re-applied in order.
- `ok: true` results leave the outbox; `ok: false` results move to Sync problems with the reason; the user can dismiss them.
- Network failure or `busy`: keep the outbox, retry with backoff (5 s, 30 s, 2 min, then every 5 min), and immediately on the browser `online` event.
