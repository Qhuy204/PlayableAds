# GeneralAi API — client guide

The API does not require a token. All data is scoped to a `deviceId` that the app generates and keeps for one installation. Send the same value for chat, SSE, and media.

Base URL: `https://general-ai-api.stemlabs.site`

Every path in this guide is appended to the base URL. Health is `https://general-ai-api.stemlabs.site/health`.

JSON requests and responses use `Content-Type: application/json` and camelCase field names. Timestamps are ISO 8601 with an offset, for example `2026-12-02T06:00:00+00:00`.

CORS is not enabled. Native apps call the API directly. A web app on another origin needs a same-origin reverse proxy, or the browser blocks the request.

## App flow

1. `GET /topics` and `GET /characters` to render the picker.
2. `POST /sse` and keep the connection open. The first frame returns `sessionId`.
3. `POST /chat` with that `sessionId`. The reply arrives on the same SSE connection, not in the `POST /chat` body.
4. `GET /styles/categories?kind=` and `GET /styles?kind=` to render a style picker. `kind` is `image_to_image` or `image_to_video`.
5. Images and videos are asynchronous jobs. Create a job, then `GET /media/jobs/{jobId}` until `status` is `done`, `error`, or `canceled`.

`GET /health` returns the text `Healthy`. This endpoint is excluded from the rate limit.

## Identity

`deviceId` is a string of 1–200 characters after trimming whitespace. Use it for `POST /sse` and `POST /chat`. Media accepts `deviceId` and creates the user when missing, so send the same string there.

Each `deviceId` has one SSE connection. A new `POST /sse` replaces the previous connection. A reply still streaming on the old session is stored with `status: "stopped"`.

## Rate limits

Limits are counted per IP in a fixed window, with no queue. Over the limit, the API returns `429`:

```json
{ "message": "Too many requests.", "retryAfterSeconds": 12 }
```

The `Retry-After` header is the wait in seconds. `retryAfterSeconds` can be absent when the server cannot compute the wait.

| Scope | Default |
|---|---|
| Every request except `/health`, `/swagger`, `/openapi` | 120 requests / 60 seconds |
| Extra limit on `POST /chat` | 20 requests / 60 seconds |
| Extra limit on `POST /media/images`, `POST /media/images/edits`, `POST /media/videos` | 10 requests / 60 seconds |

The three media create calls share one limit. Upload, job status, and cancel use only the general limit.

## Errors

A missing required field or a wrong JSON type returns `400` as Problem Details:

```json
{
  "title": "One or more validation errors occurred.",
  "status": 400,
  "errors": {
    "DeviceId": ["The DeviceId field is required."]
  }
}
```

Business errors return `{ "message": "..." }`.

| HTTP | When |
|---|---|
| 400 | Invalid body, empty prompt, disallowed image URL, no open SSE session, an unusable topic or character, or an unusable style |
| 404 | Conversation, topic, character, or job was not found for this `deviceId` |
| 409 | The conversation is already streaming, the device has too many active media jobs, or the job is already finished |
| 429 | Rate limit exceeded |
| 502 | The media provider could not be called. The message is always `Media provider is unavailable.` |

## SSE

`POST /sse`

The browser `EventSource` API only supports GET, so it cannot open this endpoint. Keep the `POST` body and read the stream.

```http
POST /sse
Content-Type: application/json
Accept: text/event-stream

{ "deviceId": "device-1" }
```

The response is `200` with `Content-Type: text/event-stream`. The connection stays open until the client closes it. Every 15 seconds the server sends a keep-alive comment:

```text
: ping
```

The first frame:

```text
event: session
data: {"sessionId":"019a0000-0000-7000-8000-000000000001"}
```

Store `sessionId` and send it on `POST /chat`. After a disconnect, call `POST /sse` again and use the new `sessionId`. A chat request with the old session returns `400` with the message `No open SSE session for this device. Connect to /sse first.`

Read the stream with `fetch`:

```javascript
const baseUrl = "https://general-ai-api.stemlabs.site";
const response = await fetch(`${baseUrl}/sse`, {
  method: "POST",
  headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
  body: JSON.stringify({ deviceId }),
});

const reader = response.body.getReader();
const decoder = new TextDecoder();
let buffer = "";

while (true) {
  const { value, done } = await reader.read();
  if (done) break;
  buffer += decoder.decode(value, { stream: true });

  let split;
  while ((split = buffer.indexOf("\n\n")) >= 0) {
    const frame = buffer.slice(0, split);
    buffer = buffer.slice(split + 2);
    if (frame.startsWith(":")) continue;

    const eventName = frame.match(/^event: (.+)$/m)?.[1];
    const data = frame
      .split("\n")
      .filter((line) => line.startsWith("data: "))
      .map((line) => line.slice(6))
      .join("\n");
    const payload = data ? JSON.parse(data) : null;
    // session | token | done | stopped | error
  }
}
```

### Chat events

| `event` | `data` | Meaning |
|---|---|---|
| `session` | `{ "sessionId" }` | The session that just opened |
| `token` | `{ "conversationId", "messageId", "delta" }` | The next text fragment of the reply |
| `done` | `{ "conversationId", "messageId" }` | The reply finished |
| `stopped` | `{ "conversationId", "messageId" }` | The SSE connection closed before the reply finished |
| `error` | `{ "conversationId", "messageId", "message" }` | The model failed. `message` is always `The model request failed.` |

Append each `delta` in order to show the reply. `messageId` is the `assistantMessageId` from the `POST /chat` acknowledgement.

## Chat

### Start or continue a conversation

`POST /chat`

An SSE connection must be open for the same `deviceId` and `sessionId`. The call returns `200` as soon as the user message is stored and an assistant message with status `streaming` is created. The assistant text arrives over SSE.

```json
{
  "deviceId": "device-1",
  "sessionId": "019a0000-0000-7000-8000-000000000001",
  "message": "Hello",
  "kind": "topic",
  "topicId": "daily-talk"
}
```

```json
{
  "conversationId": "019a0000-0000-7000-8000-000000000010",
  "userMessageId": "019a0000-0000-7000-8000-000000000011",
  "assistantMessageId": "019a0000-0000-7000-8000-000000000012"
}
```

| Field | Rules |
|---|---|
| `deviceId` | Required, at most 200 characters |
| `sessionId` | Required, from the `session` event |
| `message` | Required, 1–8000 characters after trimming whitespace |
| `conversationId` | Omit it to create a conversation. Send an existing id for this device to continue. Send an unknown id and the server creates a conversation with that id |
| `kind` | `topic`, `character`, or omitted. Used only when creating a conversation |
| `topicId` | Required when `kind` is `topic`. At most 100 characters. The topic must be active |
| `characterId` | Required when `kind` is `character`. At most 100 characters. The character must be active |

An existing conversation ignores `kind`, `topicId`, and `characterId` on later requests.

A conversation allows one `streaming` reply. Another send during that time returns `409`:

```json
{ "message": "A reply is already streaming for this conversation." }
```

Wait for `done`, `stopped`, or `error` before sending the next message.

Omitting `kind` creates a free conversation with no topic and no character.

### List conversations

`GET /chat/conversations?deviceId={deviceId}`

Optional query parameters `topicId` and `characterId` filter with AND. The most recently updated conversation comes first.

```json
{
  "conversations": [
    {
      "id": "019a0000-0000-7000-8000-000000000010",
      "kind": "topic",
      "topicId": "daily-talk",
      "topicName": "Daily talk",
      "characterId": null,
      "characterName": null,
      "title": null,
      "createdAt": "2026-12-02T06:00:00+00:00",
      "updatedAt": "2026-12-02T06:05:00+00:00"
    }
  ]
}
```

`kind` is `topic`, `character`, or `null`. `title` is currently always `null`. Display `topicName`, `characterName`, or the first message.

### Message history

`GET /chat/{conversationId}/messages?deviceId={deviceId}&limit=50`

`limit` is from 1 to 100, default 50. The page is in ascending time order and is the newest page. `hasMore: true` means older messages remain.

Request the next page with `before` set to the `id` of the first item in the page you just received:

`GET /chat/{conversationId}/messages?deviceId={deviceId}&limit=50&before={messageId}`

```json
{
  "conversationId": "019a0000-0000-7000-8000-000000000010",
  "hasMore": false,
  "messages": [
    {
      "id": "019a0000-0000-7000-8000-000000000011",
      "role": "user",
      "content": "Hello",
      "status": "done",
      "createdAt": "2026-12-02T06:05:00+00:00"
    },
    {
      "id": "019a0000-0000-7000-8000-000000000012",
      "role": "assistant",
      "content": "Hello.",
      "status": "done",
      "createdAt": "2026-12-02T06:05:00.000001+00:00"
    }
  ]
}
```

| Field | Values |
|---|---|
| `role` | `user` or `assistant` |
| `status` | `streaming`, `done`, `stopped`, `error` |

A `streaming` message has empty `content` in history until the stream finishes. After `stopped` or `error`, `content` is the text generated so far. A conversation that belongs to another device returns `404` with the message `Conversation not found.`

## Topics and characters

Only active records are returned.

`GET /topics`

```json
{
  "topics": [
    {
      "id": "daily-talk",
      "name": "Daily talk",
      "description": "Casual conversation about your day.",
      "icon": "chat",
      "suggestion": [
        "How is your day going?",
        "What is on your mind?"
      ]
    }
  ]
}
```

`GET /topics/{topicId}` returns one topic object. Missing or inactive: `404`, message `Topic not found or inactive.`

`GET /characters`

```json
{
  "characters": [
    {
      "id": "mira",
      "name": "Mira",
      "description": "A gentle companion who listens first.",
      "picture": "https://cdn.example/mira.png"
    }
  ]
}
```

`GET /characters/{characterId}` returns one character object. Missing or inactive: `404`, message `Character not found or inactive.`

`suggestion` is a list of prompt sentences for the UI. It can be an empty array. `picture` and `icon` can be `null`.

## Styles

Only active records are returned. `kind` is required.

`kind` is `image_to_image` or `image_to_video`. Any other value, including a missing `kind`, returns `400`: `Kind must be image_to_image or image_to_video.`

`GET /styles/categories?kind=image_to_image`

```json
{
  "categories": ["Portrait", "Travel"]
}
```

Names come from active styles of that `kind`. Duplicates are removed. The list is ordered by name. There is no separate category table.

`GET /styles?kind=image_to_image`

```json
{
  "styles": [
    {
      "id": "sunset-edit",
      "name": "Sunset",
      "kind": "image_to_image",
      "category": "Travel",
      "pictureBefore": "https://cdn.example/sunset-before.png",
      "pictureAfter": "https://cdn.example/sunset-after.png",
      "videoAfter": "https://cdn.example/sunset.mp4"
    }
  ]
}
```

Rows are ordered by `sortOrder`, then `name`, then `id`. `pictureBefore`, `pictureAfter`, and `videoAfter` can be `null`. `category` is 1–100 characters. The style `prompt` stays on the server and is not returned here. When a media request includes this `styleId`, the server sends that prompt to the provider.

### Use a style for an image or a video

Text-to-image (`POST /media/images`) does not take a style. Image edit and video do.

`pictureBefore`, `pictureAfter`, and `videoAfter` are previews for the picker. Do not send them as `imageUrl`. The provider receives the user's photo as `imageUrl` and the style prompt from the database. It does not receive the preview.

**Edit an image**

1. `GET /styles/categories?kind=image_to_image`, then `GET /styles?kind=image_to_image`. Show the rows for the category the user picked. Use `pictureBefore` / `pictureAfter` as the before/after thumbnails.
2. Upload the user's photo with `POST /media/uploads` and `PUT` the bytes to `uploadUrl`. Keep `fileUrl`.
3. `POST /media/images/edits` with `deviceId`, `styleId`, and `imageUrl` set to that `fileUrl`. Omit `prompt`. `aspectRatio` is optional.
4. Poll `GET /media/jobs/{jobId}?deviceId={deviceId}` until `status` is `done`, `error`, or `canceled`. The job `prompt` is the style prompt. `styleId` is the id you sent.

```json
{
  "deviceId": "device-1",
  "styleId": "sunset-edit",
  "imageUrl": "https://v3b.fal.media/files/b/cat.png",
  "aspectRatio": "16:9"
}
```

**Create a video**

Use `kind=image_to_video` for the category and style calls. Use `videoAfter` as the preview in the picker. Create the job with `POST /media/videos`. `durationSeconds` is still `5` or `10`. The preview video is not an input.

```json
{
  "deviceId": "device-1",
  "styleId": "slow-pan",
  "imageUrl": "https://v3b.fal.media/files/b/cat.png",
  "durationSeconds": 5
}
```

The style `kind` must match the call. An image style on `POST /media/videos`, or a video style on `POST /media/images/edits`, returns `400`: `Style not found or inactive.` The same message is returned when the id is missing or the style is inactive.

To skip the picker, omit `styleId` and send `prompt` yourself. A `prompt` sent together with `styleId` is ignored.

## Media

Images and videos run in the background. A create call returns `202`:

```json
{
  "jobId": "019a0000-0000-7000-8000-000000000020",
  "kind": "text_to_image",
  "status": "queued"
}
```

Each device may have at most 3 jobs in `queued` or `running` (server setting, default 3). The next job returns `409`: `Too many active media jobs.`

A prompt is at most 20000 characters after trimming whitespace. An empty prompt returns `400`: `Prompt is empty.` A longer prompt returns `400`: `Prompt is too long.`

CDN files expire after 7 days with the default server setting. Download or display them within that time. `fileUrl` and URLs in `outputs` are public links and need no header.

### Upload an image for input

`POST /media/uploads` uses only the general rate limit.

```json
{
  "deviceId": "device-1",
  "fileName": "cat.png",
  "contentType": "image/png"
}
```

`contentType` accepts `image/jpeg`, `image/png`, and `image/webp`. A parameter is allowed, for example `image/png; charset=binary`. Any other type returns `400`: `Content type must be image/jpeg, image/png, or image/webp.`

```json
{
  "uploadUrl": "https://v3.fal.media/files/upload?signature=abc",
  "fileUrl": "https://v3b.fal.media/files/b/cat.png",
  "contentType": "image/png"
}
```

Put the file bytes at `uploadUrl`, then use `fileUrl` as `imageUrl`:

```http
PUT {uploadUrl}
Content-Type: image/png

<raw image bytes>
```

This `PUT` goes straight to the CDN, not through the API. After a successful `PUT`, `fileUrl` can be used immediately.

An `imageUrl` sent to the API must be `https`, with host `fal.media` or `*.fal.media`, and with no user info, query, or fragment. Any other URL returns `400`: `Image URL must be an https fal.media URL without a query.`

URLs in `outputs` of a `done` job meet that rule, so a generated image can be sent to image edit or video.

### Create an image from a prompt

`POST /media/images`

```json
{
  "deviceId": "device-1",
  "prompt": "a cat on a chair",
  "aspectRatio": "1:1"
}
```

`aspectRatio` is optional: `1:1` (default), `16:9`, `9:16`, `4:3`, `3:4`. Any other value returns `400`: `Aspect ratio must be 1:1, 16:9, 9:16, 4:3, or 3:4.`

The job `kind` is `text_to_image`.

### Edit an image

`POST /media/images/edits`

```json
{
  "deviceId": "device-1",
  "prompt": "change the background to sunset",
  "imageUrl": "https://v3b.fal.media/files/b/cat.png",
  "aspectRatio": "16:9"
}
```

`imageUrl` is required. `aspectRatio` uses the same values as image creation. The job `kind` is `image_to_image`.

`styleId` is optional, at most 100 characters. Omit it, or send null or whitespace, and `prompt` is required as above. A `styleId` selects an active `image_to_image` style. The job stores that id and sends the style `prompt` to the provider. A `prompt` sent in the same body is ignored. A missing, inactive, or `image_to_video` style returns `400`: `Style not found or inactive.` A longer id returns `400`: `Style id is too long.`

```json
{
  "deviceId": "device-1",
  "styleId": "sunset-edit",
  "imageUrl": "https://v3b.fal.media/files/b/cat.png",
  "aspectRatio": "16:9"
}
```

### Create a video from an image

`POST /media/videos`

```json
{
  "deviceId": "device-1",
  "prompt": "the cat slowly turns its head",
  "imageUrl": "https://v3b.fal.media/files/b/cat.png",
  "durationSeconds": 5
}
```

`imageUrl` is required. `durationSeconds` is `5` (the default when omitted) or `10`. Any other value returns `400`: `Duration must be 5 or 10 seconds.`

The job `kind` is `image_to_video`.

`styleId` works the same way as image edit, and the style `kind` must be `image_to_video`.

### Get a job

`GET /media/jobs/{jobId}?deviceId={deviceId}`

Poll until `status` is `done`, `error`, or `canceled`. The server refreshes provider status at most once per second. Faster calls still return `200` with the stored status.

```json
{
  "jobId": "019a0000-0000-7000-8000-000000000020",
  "kind": "text_to_image",
  "status": "done",
  "prompt": "a cat on a chair",
  "styleId": null,
  "inputUrl": null,
  "outputs": [
    {
      "url": "https://v3b.fal.media/files/b/out.png",
      "contentType": "image/png"
    }
  ],
  "error": null,
  "createdAt": "2026-12-02T06:10:00+00:00",
  "completedAt": "2026-12-02T06:10:08+00:00"
}
```

| `status` | Meaning |
|---|---|
| `queued` | Waiting |
| `running` | In progress |
| `done` | `outputs` is present |
| `error` | Read `error` |
| `canceled` | Canceled |

`inputUrl` is set for image edit and video. `styleId` is set when the job was created from a style, and `prompt` is the sample prompt that was sent. A `done` image usually has an image `contentType`. A `done` video is usually `video/mp4`.

When the provider rejects the job, the response is still `200` and `status` becomes `error` with `error` set to `The media provider rejected the job.` When the provider returns no file, `error` is `The provider returned no media.` A transient network failure keeps the previous `status` and leaves `error` as `null`.

A wrong `deviceId` or an unknown job returns `404`: `Media job was not found.`

### Cancel a job

`POST /media/jobs/{jobId}/cancel`

```json
{ "deviceId": "device-1" }
```

Only a `queued` or `running` job can be canceled. The response is the job with `status: "canceled"`. A job that is already `done`, `error`, or `canceled` returns `409`: `Media job is already finished.`

## Bunny CDN

`GET /bunny/token`

Returns the Storage Zone read-only AccessKey so the client can download private Bunny files with the `AccessKey` header. No body.

```json
{ "token": "<read-only-key>" }
```

If `BUNNY_CDN_READONLY_TOKEN` is missing, the response is `503`: `Bunny CDN is not configured.`

## Endpoint summary

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/health` | Liveness check |
| `GET` | `/bunny/token` | Bunny CDN read-only AccessKey |
| `GET` | `/topics` | List topics |
| `GET` | `/topics/{topicId}` | One topic |
| `GET` | `/characters` | List characters |
| `GET` | `/characters/{characterId}` | One character |
| `GET` | `/styles/categories?kind=` | Category names for one style kind |
| `GET` | `/styles?kind=` | List styles for `image_to_image` or `image_to_video` |
| `POST` | `/sse` | Open the stream and receive `sessionId` plus chat tokens |
| `POST` | `/chat` | Send a message |
| `GET` | `/chat/conversations` | Conversations for a device |
| `GET` | `/chat/{conversationId}/messages` | History, paged backward |
| `POST` | `/media/uploads` | Get a URL for putting an image |
| `POST` | `/media/images` | Create an image from a prompt, `202` |
| `POST` | `/media/images/edits` | Edit an image, `202` |
| `POST` | `/media/videos` | Create a video from an image, `202` |
| `GET` | `/media/jobs/{jobId}` | Job status |
| `POST` | `/media/jobs/{jobId}/cancel` | Cancel a running job |
