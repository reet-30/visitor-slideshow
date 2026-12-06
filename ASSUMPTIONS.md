# Assumptions

| # | Gap in the requirements | What I chose | Why |
|---|---|---|---|
| 1 | How is a returning visitor identified? | A random ID stored in an httpOnly cookie (1 year) | Names are not unique, so two people called "Rahul" would be mixed up. Limitation: a new device or cleared cookies means a new visitor. |
| 2 | How long is each photo shown? | A fixed number of seconds set by DISPLAY_SECONDS (default 8) | Simple and configurable. |
| 3 | Which previous photos are replayed? | All of the visitor's earlier photos, after the new ones | Matches the brief with no extra rules. |
| 4 | What is shown on the display besides the photo? | A caption with the name the visitor typed | Gives context without extra data. |
| 5 | Consent | Required checkbox before upload, consent time stored, "Delete all my photos" button | Photos of people are shown publicly, so people need control. |
| 6 | How long are photos kept? | Until the visitor deletes them | No expiry was specified. |
| 7 | Allowed files and limits | JPEG, PNG, WebP only; 5 MB each; 5 files per upload | Common phone formats; limits protect the server. |
| 8 | What if many people upload at once? | Each request is processed independently; the display plays batches in arrival order (FIFO); rate limit of 30 uploads per minute per IP | Fair and simple. |
| 9 | Who can open the display? | Anyone with the URL | No login was required. Possible extension: a secret key in the URL. |
| 10 | Moderation | None | Out of scope. Known limitation. |
| 11 | EXIF/GPS data in photos | Removed by re-encoding every photo as JPEG | Phone photos can contain the location, which is a privacy risk. |
| 12 | HTTPS | Assumed in production; the cookie should be marked secure there | Cookies and photos should not travel unencrypted. |