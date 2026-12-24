# Attendance System - Setup

Attendance System is a multi-school attendance app for lecturers and students.
This guide sets up the Supabase backend and runs the app locally.

## 1. Create the Supabase project (free tier)

1. Go to <https://supabase.com> and sign in.
2. Click **New project**. Pick any name (for example `attendance-system`).
3. Choose a strong **database password** and save it. Choose the region closest to you.
4. Wait for the project to finish starting (about 1-2 minutes).

## 2. Run the database migrations

Open **SQL Editor** in the Supabase dashboard and run every file in
`supabase/migrations/` in name order (oldest first). Copy the whole file,
paste it, and click **Run**:

1. `20261224000001_schema.sql` - tables, indexes, signup trigger
2. `20261224000002_rls.sql` - row level security and grants
3. `20261224000003_rpcs.sql` - account and class functions, realtime
4. `20261224000004_fix_short_code_grant.sql` - lets lecturers create classes and sessions
5. `20261224000005_anon_school_id_check.sql` - lets students sign up
6. `20261224000006_student_sees_lecturer_name.sql` - lecturer name on student home

Or use the CLI from the project folder:

```bash
npx supabase login
npx supabase link --project-ref <your-project-ref>
npx supabase db push
```

The third file adds `attendance` to the realtime publication.

## 3. Turn off email confirmation

Auth -> **Providers** -> **Email** -> turn **Confirm email** OFF and save.

Students sign in with their school ID, not email, so their accounts use a
synthetic internal email (`s-<school-id>@student.attendance.local`) that cannot
receive mail. With confirmation ON, new accounts cannot log in.

## 4. Deploy the check-in Edge Function

The check-in logic must run on the server. Hall coordinates stay in the
database and are read only by this function.

From the project folder:

```bash
npx supabase link --project-ref <your-project-ref>
npx supabase functions deploy check-in
```

`SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` are added
to the function automatically by Supabase. Do **not** create secrets for them.
Do **not** put the service role key in `.env` or in Vercel.

## 5. Add environment variables

### Local

Copy `.env.example` to `.env` and fill in two values from
Supabase -> **Project Settings** -> **API**:

```bash
VITE_SUPABASE_URL=https://<your-project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<your anon / public key>
```

The anon key is safe for the browser. Never use the `service_role` key here.

### Vercel (when you deploy)

Project Settings -> **Environment Variables** -> add the same two names:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`

Build command: `npm run build`. Output directory: `dist`.
`vercel.json` already rewrites all paths to `index.html`, so `/s/<code>` links work.

## 6. Run locally

```bash
npm install
npm run dev
```

Open <http://localhost:3000>.

If the two Supabase variables are missing, the app shows a setup message
instead of crashing.

### Mock mode (development only)

To test the screens without a Supabase project, put this in `.env`:

```bash
VITE_MOCK_MODE=true
```

Mock mode keeps all data in the browser's localStorage and runs the check-in
checks locally. It is only for UI development. Never enable it on Vercel.

## 7. Try the main flow

1. **Staff**: open `/staff/signup`, create an account, then create an
   organisation on the setup page. Copy the organisation join code for other
   lecturers.
2. **Class**: create a class on `/classes`. Copy its join code.
3. **Student**: on another browser or private window, open `/student/signup`.
   Enter school ID, full name, a 4-6 digit PIN and the class code.
4. **Session**: on the class page, set the radius and duration, then click
   **Start session**. Your current location becomes the hall position.
5. **Check-in**: the student opens the `/s/<code>` link on a phone. The app
   asks for location, calls the `check-in` function, and marks the student present.
6. The class page updates the live attendance list.

## Data access rules (short version)

- Every table is protected by row level security.
- People only see data from their own organisation.
- A lecturer sees only their own classes; the organisation admin sees all
  classes in the organisation.
- Students see only the classes they joined and their own attendance rows.
- Session hall coordinates are stored in columns that the browser cannot read.
  Only the `check-in` Edge Function reads them, using the service role key.
- Attendance rows cannot be inserted, changed or deleted by the browser.
- Students never use email or a matric number. Their school ID maps to an
  internal synthetic email for Supabase Auth.

## What comes next (not built yet)

- Phase 2: rotating check-in code shown by the lecturer, live session controls.
- Later: manual present/absent marking, CSV export, attendance % per student
  and per class, defaulters list, student attendance history.
