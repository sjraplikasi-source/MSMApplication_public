-- Run once in Supabase SQL Editor after the Edge Function is deployed.
-- Replace PROJECT_REF and create the two Vault secrets beforehand.
-- Recommended Vault secret names:
--   msm_whatsapp_project_url
--   msm_whatsapp_worker_secret
-- Create these once in SQL Editor (replace the placeholders; do not commit real values):
-- select vault.create_secret('https://<project-ref>.supabase.co', 'msm_whatsapp_project_url');
-- select vault.create_secret('<same value as WHATSAPP_WORKER_SECRET>', 'msm_whatsapp_worker_secret');

-- Enable the extensions if they are not already enabled in this project.
create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Avoid duplicate scheduled jobs when this script is re-run.
select cron.unschedule(jobid)
from cron.job
where jobname = 'msm-whatsapp-notification-worker';

select cron.schedule(
  'msm-whatsapp-notification-worker',
  '* * * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'msm_whatsapp_project_url')
      || '/functions/v1/whatsapp-notifications?mode=worker',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-worker-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'msm_whatsapp_worker_secret')
    ),
    body := jsonb_build_object('triggered_at', now())
  );
  $$
);
