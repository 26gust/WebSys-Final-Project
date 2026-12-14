const nodemailer = require('nodemailer');

const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port: process.env.SMTP_PORT || 587,
    secure: false,
    auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASSWORD
    }
});

async function sendApprovalEmail(to, appointmentDetails) {
    const { documentType, pickupDate, pickupTime } = appointmentDetails;

    const mailOptions = {
        from: process.env.EMAIL_USER,
        to: to,
        subject: 'RTU Pasig - Appointment Approved',
        html: `
            <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
                <h2 style="color: #003366;">Appointment Approved</h2>
                <p>Your document request appointment has been approved. Your document will be processed before your pickup date.</p>

                <div style="background: #f8f9fa; padding: 20px; border-radius: 8px; margin: 20px 0;">
                    <p><strong>Time:</strong> ${pickupTime}</p>
                    <p><strong>Document Type:</strong> ${documentType}</p>
                    <p><strong>Pickup Date:</strong> ${new Date(pickupDate).toLocaleDateString('en-US', {
                        weekday: 'long',
                        year: 'numeric',
                        month: 'long',
                        day: 'numeric'
                    })}</p>
                </div>

                <p style="color: #dc3545;"><strong>Important:</strong> Please bring a valid ID on your pickup date.</p>

                <p style="color: #6c757d; font-size: 14px; margin-top: 30px;">
                    RTU Pasig Campus<br>
                    Document Request Office
                </p>
            </div>
        `
    };

    try {
        await transporter.sendMail(mailOptions);
        return { success: true };
    } catch (error) {
        console.error('Email error:', error);
        return { success: false, error };
    }
}

module.exports = { sendApprovalEmail };
