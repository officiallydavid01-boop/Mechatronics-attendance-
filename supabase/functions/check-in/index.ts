// Attendance System - server-side check-in
// Deploy with: npx supabase functions deploy check-in
// SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are injected by Supabase.
//
// Verifies, on the server:
//  1. Session exists, is active and is not expired.
//  2. Caller is a student account and a member of the class.
//  3. Caller has not already checked in for this session.
//  4. GPS distance is within the session radius plus an accuracy allowance.
// Phase 2 will add the rotating code shown by the lecturer.

import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

// Extra metres allowed when the phone reports a poor GPS accuracy.
const MAX_ACCURACY_ALLOWANCE_M = 50;
// Allow check-in slightly before start_at to absorb clock drift.
const EARLY_START_GRACE_MS = 60_000;

type Body = {
  code?: unknown;
  lat?: unknown;
  lon?: unknown;
  accuracy?: unknown;
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function haversineMetres(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return json({ error: 'method_not_allowed' }, 405);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !anonKey || !serviceKey) {
    return json({ error: 'server_not_configured' }, 500);
  }

  // 1. Identify the caller from their JWT.
  const authHeader = req.headers.get('Authorization') ?? '';
  if (!authHeader.startsWith('Bearer ')) {
    return json({ error: 'not_authenticated' }, 401);
  }
  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false },
  });
  const { data: userData, error: userError } = await userClient.auth.getUser();
  if (userError || !userData.user) {
    return json({ error: 'not_authenticated' }, 401);
  }
  const userId = userData.user.id;

  // 2. Read and check the request body.
  let body: Body;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'invalid_body' }, 400);
  }

  const code = typeof body.code === 'string' ? body.code.trim().toUpperCase() : '';
  const lat = typeof body.lat === 'number' && Number.isFinite(body.lat) ? body.lat : null;
  const lon = typeof body.lon === 'number' && Number.isFinite(body.lon) ? body.lon : null;
  const accuracy =
    typeof body.accuracy === 'number' && Number.isFinite(body.accuracy) && body.accuracy > 0
      ? body.accuracy
      : 0;

  if (!/^[A-Z0-9]{4,12}$/.test(code)) {
    return json({ error: 'invalid_code' }, 400);
  }
  if (lat === null || lon === null || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
    return json({ error: 'invalid_location' }, 400);
  }

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false },
  });

  // 3. Caller must be a student.
  const { data: profile } = await admin
    .from('profiles')
    .select('role')
    .eq('id', userId)
    .maybeSingle();
  if (!profile || profile.role !== 'student') {
    return json({ error: 'not_a_student' }, 403);
  }

  // 4. Session must exist.
  const { data: session } = await admin
    .from('sessions')
    .select('id, class_id, start_at, expires_at, radius_m, hall_lat, hall_lon')
    .eq('code', code)
    .maybeSingle();
  if (!session) {
    return json({ error: 'session_not_found' }, 404);
  }

  // 5. Caller must be a member of the class.
  const { data: membership } = await admin
    .from('class_members')
    .select('class_id')
    .eq('class_id', session.class_id)
    .eq('student_id', userId)
    .maybeSingle();
  if (!membership) {
    return json({ error: 'not_a_member' }, 403);
  }

  // 6. Time window.
  const now = Date.now();
  const startAt = new Date(session.start_at).getTime();
  const expiresAt = new Date(session.expires_at).getTime();
  if (now < startAt - EARLY_START_GRACE_MS) {
    return json({ error: 'session_not_started' }, 409);
  }
  if (now > expiresAt) {
    return json({ error: 'session_expired' }, 409);
  }

  // 7. Distance check with a capped accuracy allowance.
  const distance = haversineMetres(lat, lon, session.hall_lat, session.hall_lon);
  const allowance = Math.min(accuracy, MAX_ACCURACY_ALLOWANCE_M);
  if (distance > session.radius_m + allowance) {
    return json({ error: 'out_of_range', distance_m: distance, radius_m: session.radius_m }, 403);
  }

  // 8. Save attendance. The unique (session_id, student_id) index blocks duplicates.
  const { error: insertError } = await admin.from('attendance').insert({
    session_id: session.id,
    class_id: session.class_id,
    student_id: userId,
    status: 'present',
    marked_by: 'self',
    distance_m: distance,
    accuracy_m: accuracy,
  });

  if (insertError) {
    if (insertError.code === '23505') {
      return json({ error: 'already_checked_in', distance_m: distance }, 409);
    }
    return json({ error: 'server_error' }, 500);
  }

  return json({ ok: true, distance_m: distance, radius_m: session.radius_m }, 200);
});
