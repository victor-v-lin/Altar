# Altar sign-in and email setup

## 1. Sign-in (required, free)
In the [Firebase console](https://console.firebase.google.com/project/vlin-630d0/authentication/providers):
1. Authentication > Sign-in method > enable **Email/Password**.
2. Authentication > Settings > Authorized domains: make sure the site's domain is listed.
3. Authentication > Templates: set the sender name to **Altar** for verification and password reset.

Firebase sends the verification and reset emails itself.

## 2. Database rules (required for invite emails)
In Firestore > Rules, **add** this block inside `match /databases/{database}/documents`.
Keep your existing rules; other apps may share this project.

    match /invites/{id} {
      allow create: if request.auth != null
        && request.auth.token.email_verified == true
        && request.resource.data.keys().hasOnly(['to', 'fromUid', 'createdAt'])
        && request.resource.data.fromUid == request.auth.uid
        && request.resource.data.to is string;
    }

If an existing rule lets clients write to `mail`, remove it. Altar no longer uses it.
Rules add up, so also check that no broad `match /{document=**}` rule opens `invites` or `inviteLimits`.

## 3. Invite emails (optional, needs the Blaze plan)
Without this, "Send From My Mail App" still works.

For Gmail, turn on 2-step verification and create an app password. Then, on a computer:

    npm install -g firebase-tools
    firebase login
    cd functions && npm install && cd ..
    firebase functions:secrets:set SMTP_PASSWORD
    firebase deploy --only functions:altar

The deploy asks for `SMTP_USER` (the sending address) and `APP_URL` (where Altar is hosted).
Each user can send 10 invite emails a day.
