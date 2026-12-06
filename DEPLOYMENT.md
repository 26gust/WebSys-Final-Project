# Deployment Guide - RTU Pasig Appointment System

## Prerequisites
- Supabase account
- Render account
- Vercel account
- Gmail account with 2FA enabled
- Git repository

---

## Step 1: Supabase Setup

### 1.1 Create Supabase Project
1. Go to [supabase.com](https://supabase.com)
2. Create new project
3. Save your project URL and anon key

### 1.2 Run Database Schema
1. Open SQL Editor in Supabase dashboard
2. Copy contents from `database/schema.sql`
3. Execute the SQL script

### 1.3 Generate Password Hash
```bash
cd backend
npm install
node utils/hashPassword.js
```
Copy the generated hash and update the INSERT statement in schema.sql

### 1.4 Insert Test Students
Run the INSERT statements from schema.sql with the actual password hashes.

---

## Step 2: Backend Deployment (Render)

### 2.1 Prepare Repository
```bash
git init
git add .
git commit -m "Initial commit"
git remote add origin <your-github-repo-url>
git push -u origin main
```

### 2.2 Create Render Web Service
1. Go to [render.com](https://render.com)
2. Click "New +" → "Web Service"
3. Connect your GitHub repository
4. Configure:
   - **Name**: `rtu-appointment-api`
   - **Root Directory**: `backend`
   - **Build Command**: `npm install`
   - **Start Command**: `npm start`

### 2.3 Set Environment Variables
In Render dashboard, add these environment variables:

```
SUPABASE_URL=https://xxxxx.supabase.co
SUPABASE_KEY=your_supabase_anon_key
JWT_SECRET=your_random_secret_minimum_32_chars
EMAIL_USER=your_email@gmail.com
EMAIL_PASSWORD=your_gmail_app_password
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
PORT=10000
```

### 2.4 Generate JWT Secret
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

### 2.5 Setup Gmail App Password
1. Enable 2-Factor Authentication on Gmail
2. Go to: Google Account → Security → 2-Step Verification → App passwords
3. Create app password for "Mail"
4. Use this password in `EMAIL_PASSWORD`

### 2.6 Deploy
Click "Deploy" in Render. Wait for deployment to complete.
Save your backend URL: `https://rtu-appointment-api.onrender.com`

---

## Step 3: Frontend Deployment (Vercel)

### 3.1 Update API URL
Edit `frontend/js/app.js`:
```javascript
const API_URL = 'https://rtu-appointment-api.onrender.com/api';
```

### 3.2 Add RTU Logo
Place your RTU logo image at: `frontend/assets/rtu-logo.png`
(Recommended size: 512x512px, PNG format)

### 3.3 Deploy to Vercel

#### Option A: Using Vercel CLI
```bash
npm i -g vercel
vercel login
vercel --prod
```

#### Option B: Using Vercel Dashboard
1. Go to [vercel.com](https://vercel.com)
2. Click "Add New" → "Project"
3. Import your GitHub repository
4. Configure:
   - **Framework Preset**: Other
   - **Root Directory**: `./`
   - **Build Command**: Leave empty
   - **Output Directory**: `frontend`
5. Click "Deploy"

### 3.4 Get Your URL
After deployment: `https://your-project.vercel.app`

---

## Step 4: Testing

### 4.1 Test Backend API
```bash
# Health check
curl https://rtu-appointment-api.onrender.com/api/health

# Test login
curl -X POST https://rtu-appointment-api.onrender.com/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"studentNumber":"2021-00001","password":"password123"}'
```

### 4.2 Test Frontend
1. Open your Vercel URL
2. Login with:
   - Student Number: `2021-00001`
   - Password: `password123`
3. Test booking an appointment
4. Check email for confirmation

---

## Step 5: Post-Deployment Configuration

### 5.1 Update CORS (if needed)
If you get CORS errors, update `backend/server.js`:
```javascript
app.use(cors({
    origin: 'https://your-project.vercel.app'
}));
```

### 5.2 Custom Domain (Optional)
In Vercel dashboard:
1. Go to Project Settings → Domains
2. Add your custom domain
3. Update DNS records as instructed

### 5.3 Enable HTTPS
Both Vercel and Render provide automatic HTTPS. Ensure your frontend always uses `https://` for API calls.

---

## Troubleshooting

### Backend Issues

**"Connection refused"**
- Check if Render service is running
- Verify environment variables are set
- Check Render logs: Dashboard → Logs

**"Invalid credentials" on login**
- Verify password hashes in database
- Check SUPABASE_URL and SUPABASE_KEY
- Run hash generator and update database

**Email not sending**
- Verify Gmail app password (not regular password)
- Check EMAIL_USER and EMAIL_PASSWORD
- Ensure 2FA is enabled on Gmail

### Frontend Issues

**"Failed to fetch"**
- Verify API_URL in app.js matches Render URL
- Check CORS configuration
- Open browser console for detailed errors

**Calendar not showing**
- Check browser console for JavaScript errors
- Verify app.js is loaded correctly

**Login not working**
- Open Network tab in browser DevTools
- Check request/response
- Verify backend is responding

---

## Security Checklist

- [ ] All environment variables set correctly
- [ ] JWT_SECRET is random and secure
- [ ] Gmail app password (not regular password) used
- [ ] Supabase RLS policies configured
- [ ] CORS restricted to your domain
- [ ] HTTPS enabled on both frontend and backend
- [ ] No credentials committed to Git

---

## Production Readiness Checklist

- [ ] Replace sample students with real data
- [ ] Add actual RTU logo
- [ ] Configure custom domain
- [ ] Set up monitoring/alerts
- [ ] Add error tracking (e.g., Sentry)
- [ ] Implement rate limiting
- [ ] Add database backups
- [ ] Create admin dashboard
- [ ] Add appointment cancellation feature
- [ ] Implement actual availability tracking

---

## Support

For issues:
1. Check Render logs for backend errors
2. Check browser console for frontend errors
3. Verify all environment variables
4. Test API endpoints directly with curl
5. Check Supabase logs for database issues

---

**Deployment Complete!** 🎉

Your RTU Pasig Appointment System is now live:
- Frontend: `https://your-project.vercel.app`
- Backend: `https://rtu-appointment-api.onrender.com`
