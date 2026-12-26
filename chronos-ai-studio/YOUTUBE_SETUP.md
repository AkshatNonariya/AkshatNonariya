# YouTube publishing setup (Phase 4)

This build uses the official YouTube Data API, not browser playback or a
password-based uploader. No live channel has been connected by the developer.
The integration is single-owner and sends approved videos **privately only**.
It does not switch videos to public or schedule publication automatically.

## Connect your channel

1. Use your own Google account and open
   https://console.cloud.google.com/apis/library/youtube.googleapis.com .
   Choose or create your Google Cloud project, then enable YouTube Data API v3.
2. Configure Google Auth Platform / OAuth consent for your own application.
   If the app is in Testing, add your account as an authorized test user.
   Follow Google's consent, verification and quota requirements as applicable.
3. Create an OAuth client ID of type **Web application**. Add the exact
   authorized redirect URI for the deployed CHRONOS instance:
   `https://YOUR-CHRONOS-HOST/api/youtube/callback`.
   For a local single-user server, use
   `http://localhost:7860/api/youtube/callback` and open Studio on localhost.
4. Set these private environment variables on your server or hosting platform:
   ```dotenv
   CHRONOS_TOKEN=<your-private-studio-access-token>
   CHRONOS_YOUTUBE_CLIENT_ID=<your-google-oauth-client-id>
   CHRONOS_YOUTUBE_CLIENT_SECRET=<your-google-oauth-client-secret>
   CHRONOS_YOUTUBE_REDIRECT_URI=https://YOUR-CHRONOS-HOST/api/youtube/callback
   ```
   Use a strong Studio token (at least 24 characters in production).
   Never put real values in source control, public environment configuration,
   a screenshot or chat. Use HTTPS in cloud deployment; disable request-query
   logging at the app and reverse proxy because OAuth callbacks contain codes.
   The Docker image disables Uvicorn access logs.
5. Start Studio, enter the private Studio token, open **Studio settings**,
   then choose **Connect YouTube**. Complete consent in Google, select the
   intended channel, and return to Studio. Studio displays the verified
   channel ID and title. The read-only channel scope verifies the target;
   the upload scope permits media and custom thumbnails.
6. Create/render a production, approve the script, watch the rendered video,
   and approve the final export. Gate 3 then appears. Review the title,
   description, tags, category, intended audience and displayed destination.
   Check the explicit upload approval and press **Approve & upload privately**.
7. Studio records progress and the verified video ID. Open the private video
   in YouTube Studio to check processing, captions, disclosures, monetization
   and public-release settings. Use **Set approved thumbnail** if the channel
   is eligible. The export includes SRT/VTT; add the caption file in YouTube
   Studio if needed. This build deliberately does not ask for broader caption
   editing or public-publishing authorization.

## Safety and recovery

- Script, final media, and network upload approvals are separate.
- Final video and thumbnail fingerprints are recorded at the final gate.
  Upload only sends matching bytes and a verified authorized channel. Releases
  made by older builds without fingerprints require a fresh approved render.
- The upload requests private visibility and disables subscriber notifications.
  An unexpected response is not reported as a successful private upload.
- Uses an 8 MiB resumable upload chunk size. Interrupted sessions query the
  server-confirmed offset before sending remaining bytes. A successful receipt
  is persisted before marking the project uploaded. If a session expires or
  the final response cannot be verified, Studio stops and asks the owner to
  check YouTube Studio. It does not create a duplicate automatically.
- Refresh credentials and private session URLs are stored outside project
  records at `CHRONOS_DATA/.youtube/` under owner-only file permissions.
  Keep this persistent volume access-restricted; credentials are not encrypted
  at rest by the app. Disconnect removes the locally stored credential.
  Revoke Google's authorization separately from Google Account if desired.
- A Cloud project, OAuth client, eligible YouTube channel, internet access
  and YouTube API allowance are required; no purchased third-party upload API
  is required. Hosting costs and Google quota/verification restrictions vary.
  The current integration does not upload until the owner authorizes it.

## Official documentation

- OAuth web server flow: https://developers.google.com/identity/protocols/oauth2/web-server
- YouTube videos.insert: https://developers.google.com/youtube/v3/docs/videos/insert
- Resumable protocol: https://developers.google.com/youtube/v3/guides/using_resumable_upload_protocol
- Thumbnail upload: https://developers.google.com/youtube/v3/docs/thumbnails/set
- Quota / compliance: https://developers.google.com/youtube/v3/guides/quota_and_compliance_audits
