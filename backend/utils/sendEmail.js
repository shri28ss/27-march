const nodemailer = require('nodemailer');

const sendEmail = async ({ to, subject, text, html }) => {
  // Validate credentials are present
  if (!process.env.GMAIL_USER || !process.env.GMAIL_PASS) {
    console.error('❌ Email not sent: GMAIL_USER or GMAIL_PASS is missing in .env');
    return false;
  }
  if (process.env.GMAIL_PASS === 'REPLACE_WITH_YOUR_16_CHAR_APP_PASSWORD') {
    console.error('❌ Email not sent: Please replace GMAIL_PASS in .env with a real Gmail App Password.');
    console.error('   Go to: Google Account → Security → 2-Step Verification → App passwords');
    return false;
  }

  try {
    const transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: {
        user: process.env.GMAIL_USER,
        pass: process.env.GMAIL_PASS, // Must be a 16-char App Password, NOT your Gmail login password
      },
    });

    const mailOptions = {
      from: `"TurfBook" <${process.env.GMAIL_USER}>`,
      to,
      subject,
      text,
      html,
    };

    const info = await transporter.sendMail(mailOptions);
    console.log(`✅ Email sent to ${to}: ${info.response}`);
    return true;
  } catch (error) {
    console.error('❌ Error sending email:');
    console.error('   Code:', error.code);
    console.error('   Message:', error.message);
    if (error.code === 'EAUTH') {
      console.error('   👉 This is a Gmail authentication error.');
      console.error('   👉 Make sure GMAIL_PASS is a 16-char App Password (not your Gmail password).');
      console.error('   👉 2-Step Verification must be enabled on your Google Account.');
    }
    return false;
  }
};

module.exports = sendEmail;
