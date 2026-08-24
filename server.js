require('dotenv').config();
const express = require('express');
const cors = require('cors');
const nodemailer = require('nodemailer');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = Number(process.env.PORT) || 4000;
const DEFAULT_ADMIN_KEY = 'kj';
const DATA_DIR = path.join(__dirname, 'data');
const INQUIRIES_FILE = path.join(DATA_DIR, 'inquiries.json');

app.use(cors());
app.use(express.json({ limit: '1mb' }));

function ensureDataStore() {
    if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
    }

    if (!fs.existsSync(INQUIRIES_FILE)) {
        fs.writeFileSync(INQUIRIES_FILE, JSON.stringify([], null, 2));
    }
}

function readInquiries() {
    try {
        ensureDataStore();
        const raw = fs.readFileSync(INQUIRIES_FILE, 'utf8');
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [];
    } catch (error) {
        console.error('Unable to read inquiries file:', error.message);
        return [];
    }
}

function writeInquiries(inquiries) {
    ensureDataStore();
    fs.writeFileSync(INQUIRIES_FILE, JSON.stringify(inquiries, null, 2));
}

function isValidEmail(value) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value || '');
}

function buildTransport() {
    if (!process.env.MAIL_HOST || !process.env.MAIL_USER || !process.env.MAIL_PASS) {
        return null;
    }

    return nodemailer.createTransport({
        host: process.env.MAIL_HOST,
        port: Number(process.env.MAIL_PORT || 587),
        secure: Number(process.env.MAIL_PORT || 587) === 465,
        auth: {
            user: process.env.MAIL_USER,
            pass: process.env.MAIL_PASS,
        },
    });
}

function isAdminAuthorized(req) {
    const configuredKey = process.env.ADMIN_KEY || DEFAULT_ADMIN_KEY;
    const providedKey = req.headers['x-admin-key'] || req.query.key;

    return providedKey === configuredKey;
}

app.get('/api/health', (req, res) => {
    res.json({
        status: 'ok',
        service: 'sparcadex-solutions-backend',
        timestamp: new Date().toISOString(),
    });
});

app.get('/api/inquiries', (req, res) => {
    const inquiries = readInquiries();
    res.json({ count: inquiries.length, inquiries });
});

app.get('/api/admin/inquiries', (req, res) => {
    if (!isAdminAuthorized(req)) {
        return res.status(401).json({ message: 'Unauthorized. Provide a valid admin key.' });
    }

    const inquiries = readInquiries();
    return res.json({ count: inquiries.length, inquiries });
});

app.post('/api/contact', async (req, res) => {
    const { name, email, phone, company, projectType, message } = req.body || {};

    if (!name || !email || !message) {
        return res.status(400).json({
            message: 'Name, email, and message are required.',
        });
    }

    if (!isValidEmail(email)) {
        return res.status(400).json({
            message: 'Please provide a valid email address.',
        });
    }

    const inquiry = {
        id: Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
        name: String(name).trim(),
        email: String(email).trim(),
        phone: String(phone || '').trim(),
        company: String(company || '').trim(),
        projectType: String(projectType || '').trim(),
        message: String(message).trim(),
        createdAt: new Date().toISOString(),
    };

    const inquiries = readInquiries();
    inquiries.unshift(inquiry);
    writeInquiries(inquiries);

    try {
        const transport = buildTransport();
        if (transport) {
            const mailTo = process.env.MAIL_TO || process.env.MAIL_USER;
            await transport.sendMail({
                from: process.env.MAIL_USER,
                to: mailTo,
                subject: `New inquiry from ${inquiry.name}`,
                text: `
Name: ${inquiry.name}
Email: ${inquiry.email}
Phone: ${inquiry.phone || 'Not provided'}
Company: ${inquiry.company || 'Not provided'}
Project Type: ${inquiry.projectType || 'Not provided'}

Message:
${inquiry.message}
        `.trim(),
            });
            console.log('📧 Inquiry email sent successfully.');
        } else {
            console.log('📩 New inquiry saved locally:', inquiry);
        }
    } catch (error) {
        console.error('Failed to send inquiry email:', error.message);
    }

    return res.status(201).json({
        message: 'Thank you. Your inquiry has been received and we will contact you within 24 hours.',
        inquiry,
    });
});

app.get('/admin', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'admin.html'));
});

app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'sparcadex_final.html'));
});

app.use(express.static(__dirname));

app.listen(PORT, () => {
    console.log(`Sparcadex backend running at http://localhost:${PORT}`);
    console.log(`Admin dashboard available at http://localhost:${PORT}/admin`);
});
