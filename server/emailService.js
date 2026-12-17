const nodemailer = require('nodemailer');
const db = require('../db');

const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS,
  },
});

async function sendNotificationEmail({ to, subject, heading, message, actionUrl, actionText }) {
  if (!to || !process.env.EMAIL_USER || !process.env.EMAIL_PASS) {
    console.warn('Email skipped: Missing recipient or EMAIL_USER/EMAIL_PASS in .env');
    return false;
  }

  const htmlContent = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; border: 1px solid #e5e7eb; border-radius: 10px; overflow: hidden;">
      <div style="background: #4f46e5; color: #ffffff; padding: 18px 24px;">
        <h2 style="margin: 0; font-size: 20px;">BugTrack BD — Notification</h2>
      </div>
      <div style="padding: 24px; color: #1f2937; line-height: 1.6;">
        <h3 style="margin-top: 0; color: #111827;">${heading}</h3>
        <p style="font-size: 15px;">${message}</p>
        ${
          actionUrl
            ? `<div style="margin-top: 22px;">
                 <a href="${actionUrl}" style="background: #4f46e5; color: #ffffff; text-decoration: none; padding: 10px 20px; border-radius: 6px; font-weight: bold; display: inline-block;">
                   ${actionText || 'View in BugTrack BD'}
                 </a>
               </div>`
            : ''
        }
      </div>
      <div style="background: #f9fafb; color: #6b7280; padding: 12px 24px; font-size: 12px; text-align: center;">
        You received this automated alert from BugTrack BD.
      </div>
    </div>
  `;

  try {
    await transporter.sendMail({
      from: `"BugTrack BD" <${process.env.EMAIL_USER}>`,
      to,
      subject,
      html: htmlContent,
    });
    return true;
  } catch (err) {
    console.error('Error sending email:', err.message);
    return false;
  }
}

// Helper: Save In-App Notification + Send Gmail together
async function notifyUser({ userId, email, subject, heading, message, actionUrl, actionText }) {
  try {
    if (userId) {
      await db.query(
        'INSERT INTO notifications (user_id, message) VALUES ($1, $2)',
        [userId, message]
      );
    }
  } catch (err) {
    console.warn('In-app notification save skipped:', err.message);
  }

  let recipientEmail = email;
  if (!recipientEmail && userId) {
    try {
      const uRes = await db.query('SELECT email FROM users WHERE id = $1', [userId]);
      if (uRes.rows.length) recipientEmail = uRes.rows[0].email;
    } catch (err) {
      console.warn('Email lookup skipped:', err.message);
    }
  }

  if (recipientEmail) {
    await sendNotificationEmail({ to: recipientEmail, subject, heading, message, actionUrl, actionText });
  }
}

module.exports = { sendNotificationEmail, notifyUser };