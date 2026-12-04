// Supabase Edge Function: PIN Code Security (PBKDF2 Salted Hash + Lockout)
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

async function hashPin(pin: string, saltHex?: string): Promise<string> {
  const salt = saltHex
    ? new Uint8Array(saltHex.match(/.{1,2}/g)!.map((b) => parseInt(b, 16)))
    : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(pin),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: 120000, hash: 'SHA-256' },
    key,
    256
  );
  const sHex = Array.from(salt).map((b) => b.toString(16).padStart(2, '0')).join('');
  const hHex = Array.from(new Uint8Array(bits)).map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${sHex}:${hHex}`;
}

async function verifyPin(pin: string, stored: string): Promise<boolean> {
  const [saltHex, expectedHash] = stored.split(':');
  if (!saltHex || !expectedHash) return false;
  const computed = await hashPin(pin, saltHex);
  return computed === stored;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;

  const authHeader = req.headers.get('Authorization') || '';
  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: { user } } = await userClient.auth.getUser();
  if (!user) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: corsHeaders });
  }

  const admin = createClient(supabaseUrl, serviceKey);
  const { action, pin, currentPin } = await req.json();

  if (action === 'setup' || action === 'change') {
    if (!/^(\d{4}|\d{6})$/.test(pin || '')) {
      return new Response(JSON.stringify({ error: 'PIN must be 4 or 6 digits' }), { status: 400, headers: corsHeaders });
    }
    if (action === 'change') {
      const { data: existing } = await admin.from('pin_security').select('pin_hash').eq('user_id', user.id).single();
      if (!existing || !(await verifyPin(currentPin || '', existing.pin_hash))) {
        return new Response(JSON.stringify({ error: 'Current PIN incorrect' }), { status: 400, headers: corsHeaders });
      }
    }
    const pinHash = await hashPin(pin);
    await admin.from('pin_security').upsert({
      user_id: user.id,
      pin_hash: pinHash,
      pin_length: pin.length,
      failed_attempts: 0,
      locked_until: null,
      updated_at: new Date().toISOString(),
    });
    await admin.from('user_security_settings').upsert({
      user_id: user.id,
      pin_enabled: true,
      pin_verified_at: new Date().toISOString(),
    });
    return new Response(JSON.stringify({ ok: true }), { headers: corsHeaders });
  }

  if (action === 'verify') {
    const { data: row } = await admin.from('pin_security').select('*').eq('user_id', user.id).single();
    if (!row) return new Response(JSON.stringify({ error: 'PIN not configured' }), { status: 400, headers: corsHeaders });

    if (row.locked_until && new Date(row.locked_until).getTime() > Date.now()) {
      return new Response(JSON.stringify({ error: 'PIN temporarily locked due to failed attempts' }), {
        status: 429,
        headers: corsHeaders,
      });
    }

    const ok = await verifyPin(pin || '', row.pin_hash);
    if (!ok) {
      const nextAttempts = row.failed_attempts + 1;
      const lockedUntil = nextAttempts >= 5 ? new Date(Date.now() + 15 * 60 * 1000).toISOString() : null;
      await admin.from('pin_security').update({ failed_attempts: nextAttempts, locked_until: lockedUntil }).eq('user_id', user.id);
      return new Response(JSON.stringify({ error: 'Incorrect PIN' }), { status: 401, headers: corsHeaders });
    }

    await admin.from('pin_security').update({ failed_attempts: 0, locked_until: null }).eq('user_id', user.id);
    await admin.from('user_security_settings').update({ pin_verified_at: new Date().toISOString() }).eq('user_id', user.id);
    return new Response(JSON.stringify({ verified: true }), { headers: corsHeaders });
  }

  return new Response(JSON.stringify({ error: 'Unsupported action' }), { status: 400, headers: corsHeaders });
});
