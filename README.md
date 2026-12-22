# SocialPulse

SocialPulse is a social networking web app built with React and Vite, with Spring Boot for application serving and Firebase for authentication and realtime data.

Firebase Authentication manages accounts, while Cloud Firestore stores shared social data and delivers realtime updates. The project uses text posts and does not enable Firebase Storage.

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

## Quick start

### 1. Configure Firebase

Create a Firebase web app and enable Email/Password authentication and Cloud Firestore. Copy the frontend environment template:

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
```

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
