// Supabase Edge Function: SELLIFY PRO Activation & Super Admin Enforcement
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const SUPER_ADMIN_EMAIL = 'rahmatullahshah2010@gmail.com';
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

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
  const body = await req.json();

  if (body.action === 'redeem_code') {
    const code = String(body.code || '').trim().toUpperCase();
    const { data: codeRow } = await admin.from('activation_codes').select('*').eq('code', code).single();
    if (!codeRow || codeRow.is_revoked || codeRow.uses_count >= codeRow.max_uses) {
      return new Response(JSON.stringify({ error: 'Invalid, used, or revoked code' }), { status: 400, headers: corsHeaders });
    }
    if (codeRow.expires_at && new Date(codeRow.expires_at).getTime() <= Date.now()) {
      return new Response(JSON.stringify({ error: 'Activation code expired' }), { status: 400, headers: corsHeaders });
    }
    await admin.from('activation_codes').update({ uses_count: codeRow.uses_count + 1 }).eq('id', codeRow.id);
    await admin.from('activation_code_redemptions').insert({ code_id: codeRow.id, user_id: user.id });
    await admin.from('sellify_pro_activations').update({ is_active: false }).eq('user_id', user.id).eq('is_active', true);

    const expiresAt = codeRow.duration_days
      ? new Date(Date.now() + codeRow.duration_days * 86400000).toISOString()
      : null;

    await admin.from('sellify_pro_activations').insert({
      user_id: user.id,
      plan: 'pro',
      activation_type: codeRow.code_type,
      code_id: codeRow.id,
      activated_by: 'code',
      expires_at: expiresAt,
      is_active: true,
    });
    return new Response(JSON.stringify({ activated: true, expiresAt }), { headers: corsHeaders });
  }

  // Strictly enforce Super Admin on backend
  if ((user.email || '').toLowerCase() !== SUPER_ADMIN_EMAIL) {
    return new Response(JSON.stringify({ error: 'Forbidden: Super Admin only' }), { status: 403, headers: corsHeaders });
  }

  if (body.action === 'revoke_code') {
    await admin.from('activation_codes').update({ is_revoked: true, revoked_at: new Date().toISOString() }).eq('id', body.codeId);
    return new Response(JSON.stringify({ revoked: true }), { headers: corsHeaders });
  }

  return new Response(JSON.stringify({ error: 'Unsupported action' }), { status: 400, headers: corsHeaders });
});
