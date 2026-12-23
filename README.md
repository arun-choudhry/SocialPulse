# SocialPulse

SocialPulse is a social networking web app built with React and Vite, with Spring Boot for application serving and Firebase for authentication and realtime data.

Firebase Authentication manages accounts, while Cloud Firestore stores social data and delivers realtime updates. Cloudinary Free stores profile photos, post media, stories, and short videos; Firebase Storage is not used. Cloudinary's Free plan is $0 with no card required, within its monthly usage allowance.

## Technology stack

- React + Vite
- Spring Boot 3.3.4
- Java 17
- Firebase Authentication
- Cloud Firestore
- WebRTC voice/video calls

## Prerequisites

- Java 17+
- Maven (or use the included Maven wrapper)
- Node.js 18+ and npm
- A Firebase project with Authentication and Cloud Firestore enabled
- A Cloudinary Free account for photo, GIF, story, and video uploads

## Quick start

## Public website and deployment

Use [https://socialpulse-hub.web.app](https://socialpulse-hub.web.app) as the public SocialPulse address. The old `socialpulse-c819b.web.app` address redirects to it. Deploy the app with `firebase deploy --only hosting:socialpulse-hub`; the default Hosting site serves the redirect page.

Firebase does not allow deleting or replacing a project's original default Hosting site. Its root URL redirects to the public site. Keep `socialpulse-c819b.firebaseapp.com` in the Firebase Authentication `authDomain` setting; Firebase's reserved `/__/auth/...` endpoints continue to handle sign-in requests there.

To deploy an updated app:

```powershell
cd C:\Users\Public\SocialPulse
firebase deploy --only hosting:socialpulse-hub
```

### 1. Configure Firebase and Cloudinary

Create a Firebase web app and enable Email/Password authentication and Cloud Firestore. Create a Cloudinary Free account, copy the dashboard's **Cloud name**, then open **Settings → Upload → Upload presets** and create `socialpulse_unsigned` with **Signing mode: Unsigned** and **Allowed formats** `jpg,png,webp,gif,mp4,webm`.

Edit the existing `.env.local` so you keep the Firebase values that are already there. If it doesn't exist yet, create it from the template:

```powershell
cd C:\Users\Public\SocialPulse\frontend
Copy-Item .env.example .env.local
```

Set the Firebase web-app values in `frontend/.env.local`:

```dotenv
VITE_FIREBASE_API_KEY=your_api_key
VITE_FIREBASE_AUTH_DOMAIN=your-project-id.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=your-project-id
VITE_FIREBASE_APP_ID=your_app_id
VITE_CLOUDINARY_CLOUD_NAME=your_cloud_name
VITE_CLOUDINARY_UPLOAD_PRESET=socialpulse_unsigned
```

Do not add a Cloudinary API secret or Firebase service-account key to the React app. The unsigned preset name is public; Cloudinary media URLs are also public. The app checks types and file sizes in the browser, but those client checks can be bypassed. This is suitable for a small free project; use server-signed uploads for stronger enforcement on a public production site.

### 2. Run the frontend

```powershell
cd C:\Users\Public\SocialPulse\frontend
npm install
npm run dev
```

Open `http://localhost:5173`.

### 3. Run through Spring Boot

Build the frontend so it can be served by Spring Boot:

```powershell
cd C:\Users\Public\SocialPulse\frontend
npm run build
cd ..
.\mvnw.cmd spring-boot:run
```

Open `http://localhost:8080`. No local SQL database is required.

## Project structure

```text
SocialPulse/
├── frontend/                 # React/Vite application
│   ├── src/
│   │   ├── lib/firebase.js   # Firebase initialization
│   │   └── FirebaseApp.jsx   # Main application
│   └── .env.example
├── src/main/java/            # Spring Boot application
├── src/main/resources/       # Backend configuration and static assets
├── firestore.rules           # Firestore authorization rules
└── pom.xml                   # Maven configuration
```

## Firebase setup

### Create the Firebase project and web app

1. Open the [Firebase Console](https://console.firebase.google.com/) and create a project.
2. Give the project a name such as `SocialPulse`. Analytics is optional.
3. On the project overview page, choose **Web**, enter `SocialPulse Web`, and register the app.
4. Keep the Firebase web configuration shown on screen.

### Enable login and the cloud database

1. Open **Authentication → Get started → Sign-in method** and enable **Email/Password**.
2. Open **Build → Firestore Database → Create database**, choose **Production mode**, select a location, and create it.
3. In **Firestore Database → Rules**, replace the editor contents with [`firestore.rules`](firestore.rules) and publish.
4. In **Authentication → Settings → Authorized domains**, ensure `localhost` is listed.

The rules file is the database setup. There is no SQL script to run.

## Included features

- Firebase email/password registration, login, logout, email verification, and password reset
- Cloud profiles, member search, friend requests, and accepted-friend messaging
- Text posts, comments, reactions on posts and comments, and saved posts
- Cloudinary uploads for profile photos, GIF/photo posts, 24-hour stories, and Reels videos
- Realtime Firestore updates for posts, social actions, and messages
- Browser-to-browser WebRTC voice/video calls with Firestore signaling
- Bounded feed, comment, and recent-message reads with pagination
- Rich profile fields, searchable username/name keys, and JSON profile/post/saved-post export
- Client and Firestore validation for lengths, ownership, friendship, and conversation access

The Firestore rules intentionally allow signed-in members to read profile data so people can find one another. Calls require camera and microphone permission and a secure browser origin (`localhost` is allowed). Some networks require a TURN relay.

## Production notes

- Publish [`firestore.rules`](firestore.rules) in the Firebase console.
- Configure authorized Firebase domains for every deployed frontend origin.
- Configure a TURN relay if users may connect from networks that restrict peer-to-peer traffic.
- Keep deployment-specific Firebase configuration in environment variables or your deployment platform's configuration.
