import nodemailer from "nodemailer";
import "dotenv/config";

const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, MAIL_FROM } = process.env;

const transport = SMTP_HOST
  ? nodemailer.createTransport({
      host: SMTP_HOST,
      port: Number(SMTP_PORT || 587),
      secure: Number(SMTP_PORT) === 465,
      auth: { user: SMTP_USER, pass: SMTP_PASS },
    })
  : null;

// Without SMTP settings (development), the email is printed in the terminal
// so you can copy the verification / reset link and test everything for free.
export async function sendMail(to, subject, text) {
  if (!transport) {
    console.log(`\n--- EMAIL (development, not really sent) ---\nTo: ${to}\nSubject: ${subject}\n\n${text}\n--------------------------------------------\n`);
    return;
  }
  try {
    await transport.sendMail({ from: MAIL_FROM || SMTP_USER, to, subject, text });
  } catch (e) {
    console.error("Email failed:", e.message);
  }
}
