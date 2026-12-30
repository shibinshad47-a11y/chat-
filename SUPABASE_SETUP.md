# LOTTA — Beginner Supabase Setup Guide

Follow these exact clicks to connect your free Supabase backend to LOTTA.

## Step 1: Create your Supabase Project
1. Go to https://supabase.com and click **Start your project** (sign in with GitHub or Google).
2. Click **New Project**.
3. Choose your organization, type **lotta** as the Project name, set a strong database password (save it somewhere safe), pick region **South Asia (Mumbai)** for India, and click **Create new project**.
4. Wait ~1 minute until the project finishes setting up.

## Step 2: Run the Database Schema (Tables, Security, Storage & Realtime)
1. In the left sidebar, click **SQL Editor**.
2. Click **New query**.
3. Open `supabase/schema.sql` in this project, select all (`Cmd+A`), copy (`Cmd+C`), and paste it into the Supabase SQL Editor.
4. Click **Run** (green button). You should see **Success. No rows returned**.

This single script creates:
- `profiles`, `conversations`, `messages`, and `search_rate_limits` tables
- Strict **Row Level Security (RLS)** on every table (nobody can list all users)
- Rate-limited phone search (`search_user_by_phone`) — max 15 searches/hour
- `avatars` (public) and `chat-media` (private, signed URLs) storage buckets
- Real-time updates for `messages` and `conversations`

## Step 3: Enable Phone Login with Test OTP Numbers
1. In the left sidebar, click **Authentication** → **Sign In / Providers**.
2. Click **Phone** to expand it.
3. Turn ON **Enable Phone provider**.
4. Scroll to **Test Phone Numbers and OTPs**.
5. Type two test accounts separated by a comma (no spaces around `=`):
   ```
   919876543210=123456,919123456789=654321
   ```
   *(Note: If Supabase asks for an SMS provider while testing, you can temporarily select Twilio and leave placeholders or follow their Test Phone Numbers prompt; test numbers never send a real SMS.)*
6. Click **Save**.

## Step 4: Copy Your API Keys into `.env.local`
1. In the left sidebar, click **Project Settings** (gear icon) → **API**.
2. Copy **Project URL** (looks like `https://abcdefghijkl.supabase.co`).
3. Copy **anon public** key.
4. (Optional, keep secret) Copy **service_role** key. Never share it or put `NEXT_PUBLIC_` in front of it.
5. In the `lotta-chat` folder, duplicate `.env.local.example` and rename the copy to `.env.local`.
6. Paste your values:
   ```env
   NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT_ID.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=YOUR_ANON_KEY
   SUPABASE_SERVICE_ROLE_KEY=YOUR_SERVICE_ROLE_KEY
   NEXT_PUBLIC_APP_URL=http://localhost:3000
   ```

## Step 5: Run & Test LOTTA
```bash
cd /Users/shibinshadp/.gemini/antigravity/scratch/lotta-chat
npm run dev
```
Open http://localhost:3000 in two browser windows (one normal, one Incognito):
1. **Window 1:** Login with `9876543210`, OTP `123456`, set your name & optional photo.
2. **Window 2 (Incognito):** Login with `9123456789`, OTP `654321`, set a second name.
3. **Search:** In Window 1, click **New Chat**, type `9123456789`, click **Search Number**, then **Chat**.
4. **Safety:** In Window 2, open **Requests** tab and click **Accept Chat** (or **Block**).
5. **Chat, Photos & Voice:** Send text, emojis, gallery photos, camera photos, and voice notes — watch them arrive in real time with read ticks and online status!
