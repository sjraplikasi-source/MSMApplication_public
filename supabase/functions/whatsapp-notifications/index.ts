import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SUPABASE_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const FONNTE_DEVICE_TOKEN = Deno.env.get('FONNTE_DEVICE_TOKEN') ?? '';
const WHATSAPP_WORKER_SECRET = Deno.env.get('WHATSAPP_WORKER_SECRET') ?? '';
const FONNTE_WEBHOOK_SECRET = Deno.env.get('FONNTE_WEBHOOK_SECRET') ?? '';
const MSM_PUBLIC_URL = (Deno.env.get('MSM_PUBLIC_URL') ?? '').replace(/\/$/, '');

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-worker-secret',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const jsonResponse = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { ...corsHeaders, 'Content-Type': 'application/json' },
});

const adminClient = (): SupabaseClient => {
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) throw new Error('Supabase server configuration is incomplete');
  return createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
};

const safeJson = async (response: Response): Promise<Record<string, any>> => {
  const text = await response.text();
  try {
    return JSON.parse(text);
  } catch {
    return { raw_response: text.slice(0, 2000) };
  }
};

const normalize = (value: unknown) => String(value ?? '').trim();
const isAdminRole = (role: unknown) => ['admin', 'administrator', 'superadmin'].includes(normalize(role).toLowerCase());

async function requireAdmin(req: Request, db: SupabaseClient) {
  const authHeader = req.headers.get('Authorization') ?? '';
  const token = authHeader.replace(/^Bearer\s+/i, '').trim();
  if (!token || !SUPABASE_ANON_KEY) throw new Error('Unauthorized');

  const authClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: authData, error: authError } = await authClient.auth.getUser(token);
  if (authError || !authData.user) throw new Error('Unauthorized');

  const { data: profile, error: profileError } = await db
    .from('users')
    .select('id, role')
    .eq('id', authData.user.id)
    .maybeSingle();
  if (profileError || !profile || !isAdminRole(profile.role)) throw new Error('Admin access required');

  return { id: authData.user.id, role: profile.role };
}

function listOrDash(value: unknown) {
  if (value === null || value === undefined || value === '') return '-';
  return String(value);
}

function formatRmMessage(payload: Record<string, any>, referenceId: string) {
  const mechanics = Array.isArray(payload.mechanics) ? payload.mechanics : [];
  const mechanicBlock = mechanics.length
    ? mechanics.map((name: string) => `- ${name}`).join('\n')
    : '-';
  const duration = payload.duration === null || payload.duration === undefined ? '-' : `${payload.duration} Hours`;
  const hm = payload.hour_meter === null || payload.hour_meter === undefined ? '-' : Number(payload.hour_meter).toLocaleString('en-US');
  const detailUrl = `${MSM_PUBLIC_URL}/reports/${referenceId}`;

  return [
    '*NEW R&M ACTIVITY REPORT*',
    '',
    `WO: ${listOrDash(payload.wo_number)}`,
    `Date: ${listOrDash(payload.start_date)}`,
    `Equipment: ${listOrDash(payload.equipment_code)} — ${listOrDash(payload.equipment_name)}`,
    `Area: ${listOrDash(payload.area)}`,
    `Activity: ${listOrDash(payload.activity)}${payload.activity_type && payload.activity_type !== '-' ? ` / ${payload.activity_type}` : ''}`,
    `Breakdown: ${listOrDash(payload.status_breakdown)}`,
    '',
    '*PROBLEM*',
    listOrDash(payload.problem_description),
    `Failure: ${listOrDash(payload.failure)}`,
    `Component: ${listOrDash(payload.sub_component)}`,
    `Part Causing Failure: ${listOrDash(payload.part_causing_failure)}`,
    '',
    '*ACTION*',
    listOrDash(payload.action),
    `Repair Note: ${listOrDash(payload.mechanic_comment)}`,
    '',
    `Start: ${listOrDash(payload.start_date)} ${listOrDash(payload.start_hour)}`,
    `Finish: ${listOrDash(payload.finish_date)} ${listOrDash(payload.finish_hour)}`,
    `Duration: ${duration}`,
    `HM: ${hm}`,
    '',
    '*MECHANIC*',
    mechanicBlock,
    '',
    `Reported By: ${listOrDash(payload.reported_by)}`,
    '',
    `Detail Report:\n${detailUrl}`,
  ].join('\n');
}

function formatBacklogMessage(payload: Record<string, any>, referenceId: string) {
  const lines: string[] = [
    '*NEW BACKLOG REGISTERED*',
    '',
    `Registration: ${listOrDash(payload.registration_code)}`,
    `Date: ${listOrDash(payload.date)}`,
    `Unit: ${listOrDash(payload.unit_code)}`,
    `Area: ${listOrDash(payload.area)}`,
    `Priority: ${listOrDash(payload.priority).toUpperCase()}`,
    '',
    '*PROBLEM*',
    listOrDash(payload.problem),
  ];

  if (payload.need_sparepart) {
    const spareparts = Array.isArray(payload.spareparts) ? payload.spareparts : [];
    lines.push('', '*SPAREPART*');
    if (spareparts.length) {
      for (const part of spareparts) {
        const identity = [part.part_number, part.part_name].filter(Boolean).join(' — ');
        lines.push(`- ${identity || 'Part'} — ${listOrDash(part.qty)} pcs${part.remarks ? ` (${part.remarks})` : ''}`);
      }
    } else lines.push('- Required; detail not supplied');
  }

  if (payload.need_tools) {
    const tools = Array.isArray(payload.tools) ? payload.tools : [];
    lines.push('', '*SPECIAL TOOLS*');
    if (tools.length) {
      for (const tool of tools) {
        lines.push(`- ${listOrDash(tool.tool_name)}${tool.specification ? ` / ${tool.specification}` : ''} — ${listOrDash(tool.qty)}`);
      }
    } else lines.push('- Required; detail not supplied');
  }

  if (payload.need_manpower) {
    const manpower = Array.isArray(payload.manpower) ? payload.manpower : [];
    lines.push('', '*ADDITIONAL MANPOWER*');
    if (manpower.length) {
      for (const item of manpower) lines.push(`- ${listOrDash(item.skill_required)} — ${listOrDash(item.qty)} persons`);
    } else lines.push('- Required; detail not supplied');
  }

  lines.push(
    '',
    `Shutdown Required: ${payload.shutdown_required === true ? 'YES' : payload.shutdown_required === false ? 'NO' : 'Not specified'}`,
    `Reported By: ${listOrDash(payload.reported_by)}`,
    '',
    `Detail Backlog:\n${MSM_PUBLIC_URL}/backlog/detail/${referenceId}`,
  );
  return lines.join('\n');
}

function formatMessage(event: Record<string, any>) {
  const payload = event.payload_snapshot ?? {};
  if (event.event_type === 'rm_activity.created') return formatRmMessage(payload, event.reference_id);
  if (event.event_type === 'backlog.registered') return formatBacklogMessage(payload, event.reference_id);
  if (event.event_type === 'test') return normalize(payload.message) || '*TEST NOTIFIKASI MSM APPLICATION*\n\nWhatsApp integration is working.';
  throw new Error(`Unsupported event type: ${event.event_type}`);
}

function retryDelaySeconds(attempt: number) {
  return Math.min(300, 15 * (2 ** Math.max(0, attempt - 1)));
}

function isRetryableFonnteFailure(detail: string) {
  const value = detail.toLowerCase();
  return ['disconnect', 'quota', 'temporar', 'server', 'busy', 'try again', 'too many'].some((term) => value.includes(term));
}

async function insertAttempt(db: SupabaseClient, data: Record<string, any>) {
  const { error } = await db.from('notification_delivery_attempts').insert(data);
  if (error) console.error('Unable to persist notification attempt:', error.message);
}

async function runWorker(db: SupabaseClient, onlyEventId?: string) {
  if (!FONNTE_DEVICE_TOKEN) throw new Error('FONNTE_DEVICE_TOKEN is not configured');
  if (!MSM_PUBLIC_URL) throw new Error('MSM_PUBLIC_URL is not configured');

  const staleBefore = new Date(Date.now() - 3 * 60 * 1000).toISOString();
  await db.from('notification_outbox')
    .update({
      status: 'unknown',
      error_message: 'Worker lease expired before delivery status was finalized. Reconcile with Fonnte before retry.',
      processing_started_at: null,
      updated_at: new Date().toISOString(),
    })
    .eq('status', 'processing')
    .lt('processing_started_at', staleBefore);

  const { data: events, error: claimError } = await db.rpc('claim_whatsapp_notification_events', {
    p_limit: onlyEventId ? 1 : 5,
    p_event_id: onlyEventId ?? null,
  });
  if (claimError) throw claimError;

  let processed = 0;
  for (const event of (events ?? []) as Record<string, any>[]) {
    processed += 1;
    const requestStartedAt = new Date().toISOString();
    let message = '';
    try {
      message = formatMessage(event);
      if (!event.destination_group) throw new Error('WhatsApp destination group is not configured on this event');
      if (message.length > 60000) throw new Error('Formatted message exceeds Fonnte 60,000 character limit');

      await db.from('notification_outbox').update({
        message_preview: message.slice(0, 1500),
        updated_at: new Date().toISOString(),
      }).eq('id', event.id);

      const formData = new FormData();
      formData.set('target', String(event.destination_group));
      formData.set('message', message);
      formData.set('connectOnly', 'true');

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 15000);
      let response: Response;
      let body: Record<string, any>;
      try {
        response = await fetch('https://api.fonnte.com/send', {
          method: 'POST',
          headers: { Authorization: FONNTE_DEVICE_TOKEN },
          body: formData,
          signal: controller.signal,
        });
        body = await safeJson(response);
      } catch (networkError) {
        const errorMessage = networkError instanceof Error ? networkError.message : 'Network error or timeout';
        await db.from('notification_outbox').update({
          status: 'unknown',
          error_message: `Fonnte request outcome is unknown: ${errorMessage}`,
          processing_started_at: null,
          updated_at: new Date().toISOString(),
        }).eq('id', event.id);
        await insertAttempt(db, {
          outbox_id: event.id,
          attempt_number: event.attempt_count,
          attempt_type: event.event_type === 'test' ? 'test' : 'send',
          request_started_at: requestStartedAt,
          request_finished_at: new Date().toISOString(),
          error_message: errorMessage,
        });
        continue;
      } finally {
        clearTimeout(timeout);
      }

      const success = response.ok && body.status === true;
      const ids = Array.isArray(body.id) ? body.id : (body.id ? [body.id] : []);
      const firstMessageId = ids.length ? String(ids[0]) : null;
      const requestId = body.requestid === undefined ? null : String(body.requestid);
      const detail = normalize(body.detail || body.reason || body.message || `HTTP ${response.status}`);

      if (success) {
        await db.from('notification_outbox').update({
          status: 'accepted',
          accepted_at: new Date().toISOString(),
          fonnte_message_id: firstMessageId,
          fonnte_request_id: requestId,
          fonnte_status: normalize(body.process) || 'pending',
          fonnte_response: body,
          error_message: null,
          processing_started_at: null,
          updated_at: new Date().toISOString(),
        }).eq('id', event.id);

        // Apply any callback that may have raced ahead of the send response update.
        if (firstMessageId) {
          const { data: earlyCallbacks } = await db.from('notification_webhook_events')
            .select('id, fonnte_status, fonnte_state, fonnte_state_id, payload')
            .eq('fonnte_message_id', firstMessageId)
            .is('processed_at', null)
            .order('received_at', { ascending: false })
            .limit(1);
          const early = earlyCallbacks?.[0];
          if (early) {
            const callbackStatus = `${normalize(early.fonnte_status)} ${normalize(early.fonnte_state)}`.toLowerCase();
            const finalStatus = callbackStatus.includes('sent')
              ? 'sent'
              : (['invalid', 'failed', 'expired', 'url unreachable'].some((term) => callbackStatus.includes(term)) ? 'failed' : 'accepted');
            await db.from('notification_outbox').update({
              status: finalStatus,
              fonnte_status: early.fonnte_status,
              fonnte_state: early.fonnte_state,
              fonnte_state_id: early.fonnte_state_id,
              sent_at: finalStatus === 'sent' ? new Date().toISOString() : null,
              error_message: finalStatus === 'failed' ? `Fonnte delivery status: ${early.fonnte_status} ${early.fonnte_state}`.trim() : null,
              updated_at: new Date().toISOString(),
            }).eq('id', event.id);
            await db.from('notification_webhook_events').update({ processed_at: new Date().toISOString() }).eq('id', early.id);
          }
        }
      } else {
        const responseOutcomeUnknown = response.status >= 500;
        const retryable = !responseOutcomeUnknown
          && (response.status === 429 || isRetryableFonnteFailure(detail))
          && event.attempt_count < event.max_attempts;
        const nextStatus = responseOutcomeUnknown ? 'unknown' : (retryable ? 'pending' : 'failed');
        await db.from('notification_outbox').update({
          status: nextStatus,
          next_attempt_at: retryable
            ? new Date(Date.now() + retryDelaySeconds(event.attempt_count) * 1000).toISOString()
            : new Date().toISOString(),
          fonnte_response: body,
          fonnte_status: 'rejected',
          error_message: responseOutcomeUnknown
            ? `HTTP ${response.status}; Fonnte request outcome is uncertain. Reconcile before retry.`
            : detail,
          processing_started_at: null,
          updated_at: new Date().toISOString(),
        }).eq('id', event.id);
      }

      await insertAttempt(db, {
        outbox_id: event.id,
        attempt_number: event.attempt_count,
        attempt_type: event.event_type === 'test' ? 'test' : 'send',
        request_started_at: requestStartedAt,
        request_finished_at: new Date().toISOString(),
        http_status: response.status,
        fonnte_status: normalize(body.process || (success ? 'accepted' : 'rejected')),
        fonnte_message_id: firstMessageId,
        fonnte_request_id: requestId,
        response_payload: body,
        error_message: success ? null : detail,
      });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown worker error';
      await db.from('notification_outbox').update({
        status: 'failed',
        error_message: errorMessage,
        processing_started_at: null,
        updated_at: new Date().toISOString(),
      }).eq('id', event.id);
      await insertAttempt(db, {
        outbox_id: event.id,
        attempt_number: event.attempt_count,
        attempt_type: event.event_type === 'test' ? 'test' : 'send',
        request_started_at: requestStartedAt,
        request_finished_at: new Date().toISOString(),
        error_message: errorMessage,
      });
    }
    if (processed < (events?.length ?? 0)) await new Promise((resolve) => setTimeout(resolve, 500));
  }

  return { claimed: events?.length ?? 0, processed };
}

async function handleWebhook(req: Request, db: SupabaseClient, url: URL) {
  const suppliedSecret = url.searchParams.get('key') ?? '';
  if (!FONNTE_WEBHOOK_SECRET || suppliedSecret.length !== FONNTE_WEBHOOK_SECRET.length || suppliedSecret !== FONNTE_WEBHOOK_SECRET) {
    return jsonResponse({ error: 'Unauthorized webhook' }, 401);
  }

  const payload = await req.json();
  const messageId = normalize(payload.id);
  if (!messageId) return jsonResponse({ ok: true, ignored: true, reason: 'Missing Fonnte message id' });

  const statusText = normalize(payload.status);
  const stateText = normalize(payload.state);
  const stateId = payload.stateid === undefined || payload.stateid === null ? '' : String(payload.stateid);
  const eventKey = `${messageId}:${stateId || `${statusText}:${stateText}`}`;
  const { data: insertedWebhook, error: inboxError } = await db.from('notification_webhook_events').upsert({
    event_key: eventKey,
    fonnte_message_id: messageId,
    fonnte_state_id: stateId || null,
    fonnte_status: statusText || null,
    fonnte_state: stateText || null,
    payload,
  }, { onConflict: 'event_key', ignoreDuplicates: true }).select('id, processed_at').maybeSingle();
  if (inboxError) throw inboxError;

  let webhookEvent = insertedWebhook;
  if (!webhookEvent) {
    const { data: existingWebhook, error: existingWebhookError } = await db.from('notification_webhook_events')
      .select('id, processed_at')
      .eq('event_key', eventKey)
      .maybeSingle();
    if (existingWebhookError) throw existingWebhookError;
    webhookEvent = existingWebhook;
  }
  if (webhookEvent?.processed_at) return jsonResponse({ ok: true, duplicate: true, matched: true });

  const combined = `${statusText} ${stateText}`.toLowerCase();
  let outboxStatus = 'accepted';
  if (combined.includes('sent') || combined.includes('delivered') || combined.includes('read')) outboxStatus = 'sent';
  else if (['invalid', 'failed', 'expired', 'url unreachable'].some((term) => combined.includes(term))) outboxStatus = 'failed';

  const { data: matchedEvent, error: matchError } = await db.from('notification_outbox')
    .select('id, attempt_count, status')
    .eq('fonnte_message_id', messageId)
    .maybeSingle();
  if (matchError) throw matchError;

  let event = matchedEvent;
  if (event) {
    // Do not let a delayed non-terminal callback downgrade a final state.
    if (['sent', 'failed'].includes(event.status) && outboxStatus === 'accepted') {
      outboxStatus = event.status;
    }
    const update: Record<string, any> = {
      status: outboxStatus,
      fonnte_status: statusText || null,
      fonnte_state: stateText || null,
      fonnte_state_id: stateId || null,
      error_message: outboxStatus === 'failed' ? `Fonnte delivery status: ${statusText} ${stateText}`.trim() : null,
      updated_at: new Date().toISOString(),
    };
    if (outboxStatus === 'sent') update.sent_at = new Date().toISOString();
    if (outboxStatus !== 'accepted') update.processing_started_at = null;

    const { error: updateError } = await db.from('notification_outbox').update(update).eq('id', event.id);
    if (updateError) throw updateError;
  }

  if (event) {
    await db.from('notification_webhook_events').update({ processed_at: new Date().toISOString() }).eq('event_key', eventKey);
    await insertAttempt(db, {
      outbox_id: event.id,
      attempt_number: event.attempt_count,
      attempt_type: 'webhook',
      request_started_at: new Date().toISOString(),
      request_finished_at: new Date().toISOString(),
      fonnte_status: statusText,
      fonnte_message_id: messageId,
      response_payload: payload,
    });
  }

  return jsonResponse({ ok: true, matched: Boolean(event) });
}

async function handleAdminAction(req: Request, db: SupabaseClient, body: Record<string, any>) {
  const admin = await requireAdmin(req, db);
  const action = normalize(body.action);

  if (action === 'dashboard') {
    const [{ data: settings }, { data: events }, ...counts] = await Promise.all([
      db.from('notification_settings').select('whatsapp_enabled, rm_activity_enabled, backlog_enabled, whatsapp_group_id, updated_at').eq('id', 1).single(),
      db.from('notification_outbox').select('id, event_type, reference_id, destination_group, message_preview, status, attempt_count, max_attempts, fonnte_status, error_message, created_at, last_attempt_at, sent_at').order('created_at', { ascending: false }).limit(100),
      ...['pending', 'processing', 'accepted', 'sent', 'failed', 'unknown', 'skipped'].map((status) => db.from('notification_outbox').select('id', { count: 'exact', head: true }).eq('status', status)),
    ]);
    const statuses = ['pending', 'processing', 'accepted', 'sent', 'failed', 'unknown', 'skipped'];
    const totals: Record<string, number> = {};
    statuses.forEach((status, index) => { totals[status] = counts[index]?.count ?? 0; });
    return jsonResponse({ settings, events: events ?? [], totals });
  }

  if (action === 'save-settings') {
    const groupId = normalize(body.whatsapp_group_id);
    if (groupId && !/^[A-Za-z0-9._-]+@g\.us$/i.test(groupId)) {
      return jsonResponse({ error: 'Format Group ID tidak valid. Gunakan ID grup Fonnte yang berakhiran @g.us.' }, 400);
    }
    const { data, error } = await db.from('notification_settings').upsert({
      id: 1,
      whatsapp_enabled: Boolean(body.whatsapp_enabled),
      rm_activity_enabled: Boolean(body.rm_activity_enabled),
      backlog_enabled: Boolean(body.backlog_enabled),
      whatsapp_group_id: groupId || null,
      updated_by: admin.id,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'id' }).select('whatsapp_enabled, rm_activity_enabled, backlog_enabled, whatsapp_group_id, updated_at').single();
    if (error) throw error;
    return jsonResponse({ settings: data });
  }

  if (action === 'test') {
    const { data: settings, error: settingsError } = await db.from('notification_settings').select('*').eq('id', 1).single();
    if (settingsError) throw settingsError;
    if (!settings.whatsapp_enabled || !settings.whatsapp_group_id) {
      return jsonResponse({ error: 'Aktifkan WhatsApp Notification dan isi Group ID terlebih dahulu.' }, 400);
    }
    const message = `*TEST NOTIFIKASI MSM APPLICATION*\n\nTest oleh Admin pada ${new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })}.\n\nJika pesan ini diterima, koneksi MSM Application ke Fonnte dan WhatsApp Group berfungsi.`;
    const { data, error } = await db.from('notification_outbox').insert({
      event_type: 'test',
      reference_id: null,
      idempotency_key: `manual-test:${crypto.randomUUID()}`,
      destination_group: settings.whatsapp_group_id,
      payload_snapshot: { message },
      message_preview: message,
      status: 'pending',
    }).select('id').single();
    if (error) throw error;
    const workerResult = await runWorker(db, data.id);
    return jsonResponse({ queued: true, event_id: data.id, worker: workerResult });
  }

  if (action === 'retry') {
    const eventId = normalize(body.event_id);
    if (!eventId) return jsonResponse({ error: 'Event ID wajib diisi.' }, 400);
    const { data: event, error: fetchError } = await db.from('notification_outbox')
      .select('id, status, attempt_count')
      .eq('id', eventId)
      .single();
    if (fetchError) throw fetchError;
    if (event.status !== 'failed') {
      return jsonResponse({ error: `Retry otomatis hanya diperbolehkan untuk status Failed. Status saat ini: ${event.status}. Status Unknown harus direkonsiliasi terlebih dahulu.` }, 409);
    }
    const { error } = await db.from('notification_outbox').update({
      status: 'pending',
      attempt_count: 0,
      next_attempt_at: new Date().toISOString(),
      processing_started_at: null,
      accepted_at: null,
      sent_at: null,
      fonnte_message_id: null,
      fonnte_state_id: null,
      fonnte_request_id: null,
      fonnte_status: null,
      fonnte_state: null,
      fonnte_response: null,
      error_message: null,
      updated_at: new Date().toISOString(),
    }).eq('id', eventId);
    if (error) throw error;
    return jsonResponse({ ok: true, message: 'Event dikembalikan ke antrean.' });
  }

  if (action === 'run-worker') {
    const result = await runWorker(db);
    return jsonResponse({ ok: true, worker: result });
  }

  if (action === 'connection') {
    if (!FONNTE_DEVICE_TOKEN) return jsonResponse({ configured: false, error: 'FONNTE_DEVICE_TOKEN belum dikonfigurasi di Edge Function Secrets.' });
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetch('https://api.fonnte.com/device', {
        method: 'POST',
        headers: { Authorization: FONNTE_DEVICE_TOKEN },
        signal: controller.signal,
      });
      const result = await safeJson(response);
      if (result.status !== true) return jsonResponse({ configured: true, connected: false, error: normalize(result.reason || result.detail || 'Fonnte rejected the device token') });
      return jsonResponse({
        configured: true,
        connected: ['connect', 'connected'].includes(normalize(result.device_status).toLowerCase()),
        device_status: result.device_status,
        device: result.device,
        package: result.package,
        quota: result.quota,
        expired: result.expired,
        messages: result.messages,
      });
    } finally {
      clearTimeout(timeout);
    }
  }

  return jsonResponse({ error: 'Unknown action' }, 400);
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405);

  try {
    const db = adminClient();
    const url = new URL(req.url);

    if (url.searchParams.get('mode') === 'webhook') return await handleWebhook(req, db, url);

    if (url.searchParams.get('mode') === 'worker') {
      const supplied = req.headers.get('x-worker-secret') ?? '';
      if (!WHATSAPP_WORKER_SECRET || supplied.length !== WHATSAPP_WORKER_SECRET.length || supplied !== WHATSAPP_WORKER_SECRET) {
        return jsonResponse({ error: 'Unauthorized worker invocation' }, 401);
      }
      return jsonResponse({ ok: true, worker: await runWorker(db) });
    }

    const body = await req.json();
    return await handleAdminAction(req, db, body);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unexpected error';
    const status = message === 'Unauthorized' ? 401 : message === 'Admin access required' ? 403 : 500;
    console.error('whatsapp-notifications:', message);
    return jsonResponse({ error: message }, status);
  }
});
