-- MSM Application: WhatsApp notification outbox
-- Apply only after verifying the production schema matches the attached schema snapshot.

begin;

-- Stable submission keys make client retries safe after uncertain network responses.
alter table public.repair_reports
  add column if not exists client_submission_id uuid;

create unique index if not exists repair_reports_client_submission_id_uidx
  on public.repair_reports (client_submission_id)
  where client_submission_id is not null;

alter table public.backlogs
  add column if not exists client_submission_id uuid;

create unique index if not exists backlogs_client_submission_id_uidx
  on public.backlogs (client_submission_id)
  where client_submission_id is not null;

create table if not exists public.notification_settings (
  id smallint primary key default 1 check (id = 1),
  whatsapp_enabled boolean not null default false,
  rm_activity_enabled boolean not null default false,
  backlog_enabled boolean not null default false,
  whatsapp_group_id text,
  updated_by uuid,
  updated_at timestamptz not null default now()
);

insert into public.notification_settings (id)
values (1)
on conflict (id) do nothing;

create table if not exists public.notification_outbox (
  id uuid primary key default gen_random_uuid(),
  event_type text not null check (event_type in ('rm_activity.created', 'backlog.registered', 'test')),
  reference_id uuid,
  idempotency_key text not null unique,
  destination_group text not null,
  payload_snapshot jsonb not null default '{}'::jsonb,
  message_preview text,
  status text not null default 'pending'
    check (status in ('pending', 'processing', 'accepted', 'sent', 'failed', 'unknown', 'skipped')),
  attempt_count integer not null default 0 check (attempt_count >= 0),
  max_attempts integer not null default 5 check (max_attempts > 0),
  next_attempt_at timestamptz not null default now(),
  processing_started_at timestamptz,
  last_attempt_at timestamptz,
  accepted_at timestamptz,
  sent_at timestamptz,
  fonnte_message_id text,
  fonnte_state_id text,
  fonnte_request_id text,
  fonnte_status text,
  fonnte_state text,
  fonnte_response jsonb,
  error_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists notification_outbox_event_reference_uidx
  on public.notification_outbox (event_type, reference_id)
  where reference_id is not null;

create index if not exists notification_outbox_pending_idx
  on public.notification_outbox (next_attempt_at, created_at)
  where status = 'pending';

create unique index if not exists notification_outbox_fonnte_message_uidx
  on public.notification_outbox (fonnte_message_id)
  where fonnte_message_id is not null;

create table if not exists public.notification_delivery_attempts (
  id uuid primary key default gen_random_uuid(),
  outbox_id uuid not null references public.notification_outbox(id) on delete cascade,
  attempt_number integer not null,
  attempt_type text not null default 'send'
    check (attempt_type in ('send', 'webhook', 'manual_retry', 'test')),
  request_started_at timestamptz not null default now(),
  request_finished_at timestamptz,
  http_status integer,
  fonnte_status text,
  fonnte_message_id text,
  fonnte_request_id text,
  response_payload jsonb,
  error_message text,
  created_at timestamptz not null default now()
);

create index if not exists notification_delivery_attempts_outbox_idx
  on public.notification_delivery_attempts (outbox_id, created_at desc);

-- Webhook inbox closes the small race where Fonnte's callback arrives before
-- the send worker has persisted the message ID returned by /send.
create table if not exists public.notification_webhook_events (
  id uuid primary key default gen_random_uuid(),
  event_key text not null unique,
  fonnte_message_id text not null,
  fonnte_state_id text,
  fonnte_status text,
  fonnte_state text,
  payload jsonb not null default '{}'::jsonb,
  received_at timestamptz not null default now(),
  processed_at timestamptz
);

create index if not exists notification_webhook_events_unprocessed_idx
  on public.notification_webhook_events (fonnte_message_id, received_at desc)
  where processed_at is null;

-- No direct browser access to the WhatsApp queue, secrets, or delivery audit tables.
alter table public.notification_settings enable row level security;
alter table public.notification_outbox enable row level security;
alter table public.notification_delivery_attempts enable row level security;
alter table public.notification_webhook_events enable row level security;

revoke all on public.notification_settings from anon, authenticated;
revoke all on public.notification_outbox from anon, authenticated;
revoke all on public.notification_delivery_attempts from anon, authenticated;
revoke all on public.notification_webhook_events from anon, authenticated;
grant all on public.notification_settings to service_role;
grant all on public.notification_outbox to service_role;
grant all on public.notification_delivery_attempts to service_role;
grant all on public.notification_webhook_events to service_role;

-- Internal SECURITY DEFINER function. It only queues events owned by auth.uid().
create or replace function public.enqueue_whatsapp_notification(
  p_event_type text,
  p_reference_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_settings public.notification_settings%rowtype;
  v_payload jsonb;
  v_destination text;
  v_idempotency_key text;
  v_outbox_id uuid;
  v_report public.repair_reports%rowtype;
  v_backlog public.backlogs%rowtype;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select * into v_settings
  from public.notification_settings
  where id = 1;

  if not found or not v_settings.whatsapp_enabled or nullif(trim(v_settings.whatsapp_group_id), '') is null then
    return null;
  end if;

  v_destination := trim(v_settings.whatsapp_group_id);

  if p_event_type = 'rm_activity.created' then
    if not v_settings.rm_activity_enabled then
      return null;
    end if;

    select * into v_report
    from public.repair_reports
    where id = p_reference_id and submitted_by = v_uid;

    if not found then
      raise exception 'Report not found or not owned by current user';
    end if;

    select jsonb_build_object(
      'report_id', v_report.id,
      'wo_number', v_report.wo_number,
      'start_date', v_report.start_date,
      'equipment_code', coalesce(eq.code, '-'),
      'equipment_name', coalesce(eq.name, '-'),
      'area', coalesce(nullif(v_report.area, ''), ar.name, eq.maintenance_area, '-'),
      'activity', coalesce(act.name, '-'),
      'activity_type', coalesce(act_type.name, '-'),
      'status_breakdown', coalesce(v_report.status_breakdown::text, '-'),
      'problem_description', coalesce(v_report.problem_description, '-'),
      'part_causing_failure', coalesce(v_report.part_causing_failure, '-'),
      'part_number', coalesce(v_report.part_number, '-'),
      'failure', coalesce(f.name, '-'),
      'diagnosis', coalesce(d.name, '-'),
      'sub_component', coalesce(sc.name, '-'),
      'action', coalesce(a.name, '-'),
      'mechanic_comment', coalesce(v_report.mechanic_comment, '-'),
      'start_hour', coalesce(v_report.start_hour::text, '-'),
      'finish_date', coalesce(v_report.finish_date::text, '-'),
      'finish_hour', coalesce(v_report.finish_hour::text, '-'),
      'duration', v_report.duration,
      'hour_meter', v_report.hour_meter,
      'mechanics', coalesce((
        select jsonb_agg(e.name order by e.name)
        from public.repair_reports_manpower rpm
        join public.employees e on e.id = rpm.employee_id
        where rpm.report_id = v_report.id
      ), '[]'::jsonb),
      'reported_by', coalesce((select u.name from public.users u where u.id = v_report.submitted_by), 'Unknown'),
      'detail_url', null
    )
    into v_payload
    from (select 1) x
    left join public.equipment eq on eq.id = v_report.equipment_id
    left join public.area ar on ar.id = v_report.area_id
    left join public.activities act on act.id = v_report.activity_id
    left join public.activity_type act_type on act_type.id = v_report.activity_type_id
    left join public.failure f on f.id = v_report.failure_id
    left join public.diagnosis d on d.id = v_report.diagnosis_id
    left join public.sub_component sc on sc.id = v_report.sub_component_id
    left join public.action a on a.id = v_report.action_id;

    v_idempotency_key := 'rm_activity.created:' || p_reference_id::text;

  elsif p_event_type = 'backlog.registered' then
    if not v_settings.backlog_enabled then
      return null;
    end if;

    select * into v_backlog
    from public.backlogs
    where id = p_reference_id and created_by = v_uid;

    if not found then
      raise exception 'Backlog not found or not owned by current user';
    end if;

    select jsonb_build_object(
      'backlog_id', v_backlog.id,
      'registration_code', coalesce(v_backlog.registration_code, '-'),
      'date', v_backlog.date,
      'unit_code', v_backlog.unit_code,
      'area', coalesce(eq.maintenance_area, '-'),
      'priority', coalesce(v_backlog.priority, 'Low'),
      'problem', v_backlog.problem,
      'need_sparepart', coalesce(v_backlog.need_sparepart, false),
      'spareparts', coalesce((
        select jsonb_agg(jsonb_build_object(
          'part_number', sp.part_number,
          'part_name', sp.part_name,
          'qty', sp.qty,
          'remarks', sp.remarks
        ) order by sp.created_at, sp.id)
        from public.backlog_spareparts sp
        where sp.backlog_id = v_backlog.id
          and (nullif(trim(coalesce(sp.part_number, '')), '') is not null
            or nullif(trim(coalesce(sp.part_name, '')), '') is not null)
      ), '[]'::jsonb),
      'need_tools', coalesce(v_backlog.need_tools, false),
      'tools', coalesce((
        select jsonb_agg(jsonb_build_object(
          'tool_name', t.tool_name,
          'specification', t.specification,
          'qty', t.qty,
          'remarks', t.remarks
        ) order by t.created_at, t.id)
        from public.backlog_tools t
        where t.backlog_id = v_backlog.id
          and nullif(trim(coalesce(t.tool_name, '')), '') is not null
      ), '[]'::jsonb),
      'need_manpower', coalesce(v_backlog.need_manpower, false),
      'manpower', coalesce((
        select jsonb_agg(jsonb_build_object(
          'skill_required', m.skill_required,
          'qty', m.qty,
          'remarks', m.remarks
        ) order by m.created_at, m.id)
        from public.backlog_manpower m
        where m.backlog_id = v_backlog.id
          and nullif(trim(coalesce(m.skill_required, '')), '') is not null
      ), '[]'::jsonb),
      'need_shutdown', coalesce(v_backlog.need_shutdown, false),
      'shutdown_required', v_backlog.shutdown_required,
      'reported_by', coalesce((select u.name from public.users u where u.id = v_backlog.created_by), 'Unknown'),
      'detail_url', null
    )
    into v_payload
    from (select 1) x
    left join public.equipment eq on eq.code = v_backlog.unit_code;

    v_idempotency_key := 'backlog.registered:' || p_reference_id::text;
  else
    raise exception 'Unsupported WhatsApp event type: %', p_event_type;
  end if;

  insert into public.notification_outbox (
    event_type, reference_id, idempotency_key, destination_group, payload_snapshot, status
  ) values (
    p_event_type, p_reference_id, v_idempotency_key, v_destination, coalesce(v_payload, '{}'::jsonb), 'pending'
  )
  on conflict (idempotency_key) do nothing
  returning id into v_outbox_id;

  if v_outbox_id is null then
    select id into v_outbox_id
    from public.notification_outbox
    where idempotency_key = v_idempotency_key;
  end if;

  return v_outbox_id;
end;
$$;

revoke all on function public.enqueue_whatsapp_notification(text, uuid) from public, anon;
grant execute on function public.enqueue_whatsapp_notification(text, uuid) to authenticated;

-- R&M Activity create transaction: report + mechanics + optional HM + outbox event.
create or replace function public.create_rm_activity_with_notification(
  p_report jsonb,
  p_employee_ids uuid[],
  p_submission_id uuid
)
returns uuid
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_report_id uuid;
  v_existing_owner uuid;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;
  if p_submission_id is null then
    raise exception 'Submission ID is required';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_submission_id::text, 0));

  select id, submitted_by into v_report_id, v_existing_owner
  from public.repair_reports
  where client_submission_id = p_submission_id;

  if v_report_id is not null then
    if v_existing_owner is distinct from v_uid then
      raise exception 'Submission key already used';
    end if;
    return v_report_id;
  end if;

  insert into public.repair_reports (
    wo_number, equipment_id, failure_id, diagnosis_id, action_id, instruction_id,
    reason_id, sub_component_id, finding_id, problems_id, activity_id, activity_type_id,
    part_number, start_date, start_hour, finish_date, finish_hour, area, hour_meter,
    shift, status_breakdown, activity_status, mechanic_comment, submitted_by,
    approved_by, approved_name, status, area_id, problem_description,
    approved_by_id, duration, part_causing_failure, client_submission_id
  ) values (
    nullif(p_report->>'wo_number', ''),
    nullif(p_report->>'equipment_id', '')::uuid,
    nullif(p_report->>'failure_id', '')::uuid,
    nullif(p_report->>'diagnosis_id', '')::uuid,
    nullif(p_report->>'action_id', '')::uuid,
    nullif(p_report->>'instruction_id', '')::uuid,
    nullif(p_report->>'reason_id', '')::uuid,
    nullif(p_report->>'sub_component_id', '')::uuid,
    nullif(p_report->>'finding_id', '')::uuid,
    nullif(p_report->>'problems_id', '')::uuid,
    nullif(p_report->>'activity_id', '')::uuid,
    nullif(p_report->>'activity_type_id', '')::uuid,
    nullif(p_report->>'part_number', ''),
    nullif(p_report->>'start_date', '')::date,
    nullif(p_report->>'start_hour', '')::time,
    nullif(p_report->>'finish_date', '')::date,
    nullif(p_report->>'finish_hour', '')::time,
    nullif(p_report->>'area', ''),
    nullif(p_report->>'hour_meter', '')::integer,
    coalesce(nullif(p_report->>'shift', ''), 'Shift 1')::public.shift,
    coalesce(nullif(p_report->>'status_breakdown', ''), 'Schedule')::public.status_breakdown,
    coalesce(nullif(p_report->>'activity_status', ''), 'RFU')::public.activity_status,
    nullif(p_report->>'mechanic_comment', ''),
    v_uid,
    null,
    null,
    coalesce(nullif(p_report->>'status', ''), 'submitted'),
    nullif(p_report->>'area_id', '')::uuid,
    nullif(p_report->>'problem_description', ''),
    null,
    nullif(p_report->>'duration', '')::numeric,
    nullif(p_report->>'part_causing_failure', ''),
    p_submission_id
  ) returning id into v_report_id;

  if coalesce(array_length(p_employee_ids, 1), 0) > 0 then
    insert into public.repair_reports_manpower (report_id, employee_id)
    select v_report_id, e.employee_id
    from unnest(p_employee_ids) as e(employee_id)
    where e.employee_id is not null
    on conflict do nothing;
  end if;

  if nullif(p_report->>'hour_meter', '') is not null
     and nullif(p_report->>'equipment_id', '') is not null
     and nullif(p_report->>'start_date', '') is not null then
    insert into public.hour_meter_readings (equipment_id, reading_date, hours)
    values (
      (p_report->>'equipment_id')::uuid,
      (p_report->>'start_date')::date,
      (p_report->>'hour_meter')::numeric
    )
    on conflict (equipment_id, reading_date)
    do update set hours = excluded.hours;
  end if;

  perform public.enqueue_whatsapp_notification('rm_activity.created', v_report_id);
  return v_report_id;
end;
$$;

revoke all on function public.create_rm_activity_with_notification(jsonb, uuid[], uuid) from public, anon;
grant execute on function public.create_rm_activity_with_notification(jsonb, uuid[], uuid) to authenticated;

-- Backlog create transaction: header + all child rows + outbox event.
create or replace function public.create_backlog_with_notification(
  p_backlog jsonb,
  p_spareparts jsonb,
  p_tools jsonb,
  p_manpower jsonb,
  p_submission_id uuid
)
returns uuid
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_backlog_id uuid;
  v_existing_owner uuid;
  v_spare jsonb;
  v_tool jsonb;
  v_man jsonb;
  v_registration_code text;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;
  if p_submission_id is null then
    raise exception 'Submission ID is required';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_submission_id::text, 0));

  select id, created_by into v_backlog_id, v_existing_owner
  from public.backlogs
  where client_submission_id = p_submission_id;

  if v_backlog_id is not null then
    if v_existing_owner is distinct from v_uid then
      raise exception 'Submission key already used';
    end if;
    return v_backlog_id;
  end if;

  v_registration_code := nullif(p_backlog->>'registration_code', '');
  -- Offline registrations may use a locally generated code. Replace it if it
  -- collided while the device was offline so the queue can sync without edits.
  if v_registration_code is null or exists (
    select 1 from public.backlogs b where b.registration_code = v_registration_code
  ) then
    v_registration_code := public.generate_backlog_registration_code();
  end if;

  insert into public.backlogs (
    unit_code, problem, date, need_sparepart, need_tools, need_manpower,
    need_shutdown, shutdown_required, registration_code, status, created_by,
    created_at, priority, client_submission_id
  ) values (
    nullif(p_backlog->>'unit_code', ''),
    nullif(p_backlog->>'problem', ''),
    nullif(p_backlog->>'date', '')::date,
    coalesce((p_backlog->>'need_sparepart')::boolean, false),
    coalesce((p_backlog->>'need_tools')::boolean, false),
    coalesce((p_backlog->>'need_manpower')::boolean, false),
    coalesce((p_backlog->>'need_shutdown')::boolean, false),
    nullif(p_backlog->>'shutdown_required', '')::boolean,
    v_registration_code,
    'draft',
    v_uid,
    now(),
    coalesce(nullif(p_backlog->>'priority', ''), 'Low'),
    p_submission_id
  ) returning id into v_backlog_id;

  for v_spare in select value from jsonb_array_elements(coalesce(p_spareparts, '[]'::jsonb))
  loop
    if nullif(trim(coalesce(v_spare->>'part_number', '')), '') is not null
       or nullif(trim(coalesce(v_spare->>'part_name', '')), '') is not null then
      insert into public.backlog_spareparts (
        backlog_id, part_number, part_name, qty, remarks, image_url, created_at
      ) values (
        v_backlog_id,
        nullif(v_spare->>'part_number', ''),
        nullif(v_spare->>'part_name', ''),
        coalesce(nullif(v_spare->>'qty', '')::integer, 1),
        nullif(v_spare->>'remarks', ''),
        nullif(v_spare->>'image_url', ''),
        now()
      );
    end if;
  end loop;

  for v_tool in select value from jsonb_array_elements(coalesce(p_tools, '[]'::jsonb))
  loop
    if nullif(trim(coalesce(v_tool->>'tool_name', '')), '') is not null then
      insert into public.backlog_tools (
        backlog_id, tool_name, specification, qty, remarks, created_at
      ) values (
        v_backlog_id,
        nullif(v_tool->>'tool_name', ''),
        nullif(v_tool->>'specification', ''),
        coalesce(nullif(v_tool->>'qty', '')::integer, 1),
        nullif(v_tool->>'remarks', ''),
        now()
      );
    end if;
  end loop;

  for v_man in select value from jsonb_array_elements(coalesce(p_manpower, '[]'::jsonb))
  loop
    if nullif(trim(coalesce(v_man->>'skill_required', '')), '') is not null then
      insert into public.backlog_manpower (
        backlog_id, skill_required, qty, remarks, created_at
      ) values (
        v_backlog_id,
        nullif(v_man->>'skill_required', ''),
        coalesce(nullif(v_man->>'qty', '')::integer, 1),
        nullif(v_man->>'remarks', ''),
        now()
      );
    end if;
  end loop;

  perform public.enqueue_whatsapp_notification('backlog.registered', v_backlog_id);
  return v_backlog_id;
end;
$$;

revoke all on function public.create_backlog_with_notification(jsonb, jsonb, jsonb, jsonb, uuid) from public, anon;
grant execute on function public.create_backlog_with_notification(jsonb, jsonb, jsonb, jsonb, uuid) to authenticated;

-- Worker-only atomic claim: parallel invocations cannot claim the same row.
create or replace function public.claim_whatsapp_notification_events(
  p_limit integer default 10,
  p_event_id uuid default null
)
returns setof public.notification_outbox
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  return query
  with picked as (
    select n.id
    from public.notification_outbox n
    where n.status = 'pending'
      and n.next_attempt_at <= now()
      and n.attempt_count < n.max_attempts
      and (p_event_id is null or n.id = p_event_id)
    order by n.created_at
    for update skip locked
    limit least(greatest(coalesce(p_limit, 10), 1), 25)
  )
  update public.notification_outbox n
  set status = 'processing',
      attempt_count = n.attempt_count + 1,
      processing_started_at = now(),
      last_attempt_at = now(),
      updated_at = now()
  from picked
  where n.id = picked.id
  returning n.*;
end;
$$;

revoke all on function public.claim_whatsapp_notification_events(integer, uuid) from public, anon, authenticated;
grant execute on function public.claim_whatsapp_notification_events(integer, uuid) to service_role;

commit;
