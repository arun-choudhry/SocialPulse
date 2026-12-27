# SocialPulse

SocialPulse is a React single-page social app served by Spring Boot. The app uses its Spring Boot API for accounts, Turso for account and social data, and Cloudinary Free for profile photos, post media, GIFs, stories, and short videos. Cloudinary uploads are signed by the API, so the API secret stays on the server. Firebase Authentication and Firestore are not used for new app data; the existing Firebase project and its data remain untouched as a backup. Everyone registers again in the new system.

## Requirements

- Java 17 or newer
- Node.js and npm
- A Turso database and auth token
- A Cloudinary account with its cloud name, API key, and API secret

Cloudinary Free has a shared monthly credit allowance for storage, delivery, and transformations. It is free to use but has limits; this is not unlimited storage. Keep an eye on usage in the Cloudinary dashboard.

## Configure the server

Set these as environment variables on the Spring Boot API host. Never put `TURSO_AUTH_TOKEN` or `CLOUDINARY_API_SECRET` in the React frontend or send them in chat.

| Variable | Value |
| --- | --- |
| `TURSO_DATABASE_URL` | Turso `libsql://...` database URL |
| `TURSO_AUTH_TOKEN` | Turso database token |
| `CLOUDINARY_CLOUD_NAME` | Cloudinary cloud name |
| `CLOUDINARY_API_KEY` | Cloudinary API key |
| `CLOUDINARY_API_SECRET` | Cloudinary API secret |
| `SOCIALPULSE_ALLOWED_ORIGINS` | Comma-separated frontend origins; include localhost for development |

You can use `.env.server.example` as a reference. The API creates its tables in Turso when it starts; no manual schema paste is needed.

For Render, add the values in **Dashboard → your `socialpulse-api` service → Environment**. The `render.yaml` file lists the required variables. Get the Cloudinary values from the Cloudinary dashboard's API credentials section. The API secret belongs only in Render's environment settings.

## Run locally

1. Set the server environment variables from the table above, then start Spring Boot:

   ```powershell
   cd C:\Users\Public\SocialPulse
   .\mvnw.cmd spring-boot:run
   ```

2. In a second terminal, create `frontend/.env.local` with the local API address:

   ```dotenv
   VITE_API_BASE_URL=http://localhost:8080
   ```

3. Run React:

   ```powershell
   cd C:\Users\Public\SocialPulse\frontend
   npm ci
   npm run dev
   ```

4. Open `http://localhost:5173`.

## Deploy

Deploy the Spring Boot API with the Turso and Cloudinary environment variables above. Set `SOCIALPULSE_ALLOWED_ORIGINS` to `https://mysocialpulse.web.app,https://socialpulse-hub.web.app`. Set the public API HTTPS URL in `frontend/.env.local` as `VITE_API_BASE_URL`, build React, and deploy Firebase Hosting:

```powershell
cd C:\Users\Public\SocialPulse\frontend
npm ci
npm run build
cd ..
firebase deploy --only hosting:mysocialpulse,hosting:socialpulse-hub,hosting:default
```

The deployed frontend needs the public API URL. Media uploads also need the Cloudinary values configured on the Spring Boot server.

## Current account notes

- Existing Firebase passwords cannot be transferred. Users need to register again; the previous Firebase project remains available as a backup.
- Password reset email is not enabled until an email sender is configured for the Spring API.
- Uploaded media is publicly viewable so profile photos and shared posts can display. Do not upload private information.
- Live social updates use short polling from React; WebRTC calls need camera/microphone permissions and some networks may need a TURN relay.
