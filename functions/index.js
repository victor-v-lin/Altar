// Sends Altar invite emails. The app creates invites/{id} = { to, fromUid, createdAt };
// the wording is fixed here so the app can't be used to send arbitrary mail.
const { onDocumentCreated } = require("firebase-functions/v2/firestore");
const { defineSecret, defineString } = require("firebase-functions/params");
const { initializeApp } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");
const { getFirestore } = require("firebase-admin/firestore");
const nodemailer = require("nodemailer");

initializeApp();

const SMTP_PASSWORD = defineSecret("SMTP_PASSWORD");
const SMTP_HOST = defineString("SMTP_HOST", { default: "smtp.gmail.com" });
const SMTP_PORT = defineString("SMTP_PORT", { default: "465" });
const SMTP_USER = defineString("SMTP_USER");
const APP_URL = defineString("APP_URL");
const DAILY_LIMIT = 10;

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

exports.sendAltarInvite = onDocumentCreated(
  { document: "invites/{inviteId}", secrets: [SMTP_PASSWORD], maxInstances: 2 },
  async (event) => {
    const snap = event.data;
    if (!snap) return;
    const { to, fromUid } = snap.data();
    const fail = (error) => snap.ref.update({ status: "error", error });

    if (typeof to !== "string" || to.length > 254 || !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(to)) return fail("bad address");
    const sender = await getAuth().getUser(String(fromUid)).catch(() => null);
    if (!sender || !sender.emailVerified) return fail("sender not verified");

    // Per-user daily cap, counted in a transaction. Only the server can touch inviteLimits.
    const day = new Date().toISOString().slice(0, 10);
    const ref = getFirestore().doc(`inviteLimits/${sender.uid}`);
    const allowed = await getFirestore().runTransaction(async (tx) => {
      const data = (await tx.get(ref)).data();
      const count = data?.day === day ? data.count : 0;
      if (count >= DAILY_LIMIT) return false;
      tx.set(ref, { day, count: count + 1 });
      return true;
    });
    if (!allowed) return fail("daily limit reached");

    const name = (sender.displayName || sender.email).replace(/[\r\n]+/g, " ").slice(0, 60);
    const link = new URL(APP_URL.value());
    link.searchParams.set("inviteBy", sender.email.toLowerCase());

    const transport = nodemailer.createTransport({
      host: SMTP_HOST.value(),
      port: Number(SMTP_PORT.value()),
      secure: SMTP_PORT.value() === "465",
      auth: { user: SMTP_USER.value(), pass: SMTP_PASSWORD.value() }
    });
    try {
      await transport.sendMail({
        from: { name: "Altar", address: SMTP_USER.value() },
        replyTo: sender.email,
        to,
        subject: `${name} invited you to pray together on Altar`,
        text: `${name} invited you to pray together on Altar.\n\nSign up with ${to}:\n${link}`,
        html: `<p><strong>${esc(name)}</strong> invited you to pray together on <strong>Altar</strong>.</p><p><a href="${esc(link.toString())}">Open Altar and sign up</a></p>`
      });
    } catch (e) {
      console.error("invite send failed", e.code || e.message);
      return fail("send failed");
    }
    return snap.ref.update({ status: "sent", sentAt: Date.now() });
  }
);
