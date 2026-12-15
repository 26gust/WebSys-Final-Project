// Supabase Edge entrypoint. Only the server has the service key.
import { createClient } from 'npm:@supabase/supabase-js@2.120.0';
import './config/rules.js';
import { portalHandler } from './portal-handler.mjs';

const client = (headers = {}) => createClient(Deno.env.get('SUPABASE_URL'), Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'), {
    global: { headers },
    auth: { persistSession: false, autoRefreshToken: false }
});
Deno.serve(portalHandler(client(), globalThis.portalRules, client));
