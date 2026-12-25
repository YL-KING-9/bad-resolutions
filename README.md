# Bad Resolutions

A New Year's fridge game. Claim a fridge with Google, pin public resolutions, and
share its link. Friends can pin sealed notes as guests. The notes open at midnight
on January 1, 2027 in the fridge owner's timezone.

Each fridge code is the last part of its share link. Join by code adds the fridge
to the Friends’ fridges bar. Signed-in history syncs privately in Firestore, and
guest history stays in the current browser.

## Run locally

```sh
npm ci
npm run dev
npm test
npm run build
```

Copy `.env.example` to `.env.local` and fill in the Firebase web config for real
data. With the config empty, the game uses a local demo and seeds `/u/demo`.

For local Firebase testing, set `VITE_FIREBASE_EMULATORS=true` and run the Auth
and Firestore emulators. The Firebase CLI requires Java 25 or later.

```sh
npx firebase-tools emulators:start --project demo-bad-resolutions --only auth,firestore
npx firebase-tools emulators:exec --project demo-bad-resolutions --only firestore "node --test tests/"
```

## Deploy

1. On Firebase Spark, create a Firestore database in Native mode, register a web
   app, and enable Google in Firebase Authentication.
2. Add the Vercel hostname to Firebase Authentication's authorized domains.
3. Deploy the rules with `npx firebase-tools deploy --only firestore:rules --project PROJECT_ID`.
4. Set the four Firebase web config values from `.env.example` in Vercel. Build
   with `npm run build` and serve `dist`. The SPA rewrite supports `/u/:slug`.

The browser talks to Firebase directly. Each fridge has a profile, a slug
reservation, a board document, and a sealed-text document. The profile and board
are public. Firestore Security Rules use server time to block reads of the
sealed-text document until its deadline. The browser fetches a fridge with a
few document reads, without a polling loop or a custom API.

The [Firebase Spark quotas](https://firebase.google.com/docs/firestore/quotas#free-quota)
are shared by the entire project.
