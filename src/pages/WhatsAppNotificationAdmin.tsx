import React, { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import {
  Activity,
  CheckCircle2,
  Clock3,
  Loader2,
  MessageCircle,
  RefreshCw,
  Save,
  Send,
  Settings2,
  ShieldAlert,
  XCircle,
} from 'lucide-react';

type Settings = {
  whatsapp_enabled: boolean;
  rm_activity_enabled: boolean;
  backlog_enabled: boolean;
  whatsapp_group_id: string | null;
  updated_at?: string;
};

type EventRow = {
  id: string;
  event_type: string;
  reference_id: string | null;
  destination_group: string;
  message_preview: string | null;
  status: string;
  attempt_count: number;
  max_attempts: number;
  fonnte_status: string | null;
  error_message: string | null;
  created_at: string;
  last_attempt_at: string | null;
  sent_at: string | null;
};

const emptySettings: Settings = {
  whatsapp_enabled: false,
  rm_activity_enabled: false,
  backlog_enabled: false,
  whatsapp_group_id: '',
};

const statusStyle: Record<string, string> = {
  pending: 'bg-amber-100 text-amber-800',
  processing: 'bg-blue-100 text-blue-800',
  accepted: 'bg-indigo-100 text-indigo-800',
  sent: 'bg-emerald-100 text-emerald-800',
  failed: 'bg-red-100 text-red-800',
  unknown: 'bg-orange-100 text-orange-800',
  skipped: 'bg-gray-100 text-gray-700',
};

const formatDate = (value?: string | null) => value
  ? new Date(value).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })
  : '-';

async function invokeNotificationAdmin(action: string, extra: Record<string, any> = {}) {
  const { data, error } = await supabase.functions.invoke('whatsapp-notifications', {
    body: { action, ...extra },
  });
  if (error) throw error;
  if (data?.error) throw new Error(data.error);
  return data;
}

export default function WhatsAppNotificationAdmin() {
  const { user } = useAuth();
  const [settings, setSettings] = useState<Settings>(emptySettings);
  const [events, setEvents] = useState<EventRow[]>([]);
  const [totals, setTotals] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [actionLoading, setActionLoading] = useState('');
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [connection, setConnection] = useState<any>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const data = await invokeNotificationAdmin('dashboard');
      setSettings({ ...emptySettings, ...(data.settings || {}) });
      setEvents(data.events || []);
      setTotals(data.totals || {});
    } catch (error: any) {
      setNotice({ type: 'error', text: error?.message || 'Gagal memuat monitoring notifikasi.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user?.role === 'admin' || user?.role === 'administrator' || user?.role === 'superadmin') {
      void loadDashboard();
    }
  }, [user, loadDashboard]);

  const runAction = async (key: string, action: string, extra: Record<string, any> = {}) => {
    setActionLoading(key);
    setNotice(null);
    try {
      const result = await invokeNotificationAdmin(action, extra);
      setNotice({ type: 'success', text: result?.message || `Proses ${action} berhasil.` });
      await loadDashboard();
    } catch (error: any) {
      setNotice({ type: 'error', text: error?.message || `Proses ${action} gagal.` });
    } finally {
      setActionLoading('');
    }
  };

  const saveSettings = async () => {
    setSaving(true);
    setNotice(null);
    try {
      await invokeNotificationAdmin('save-settings', settings);
      setNotice({ type: 'success', text: 'Pengaturan WhatsApp berhasil disimpan.' });
      await loadDashboard();
    } catch (error: any) {
      setNotice({ type: 'error', text: error?.message || 'Gagal menyimpan pengaturan.' });
    } finally {
      setSaving(false);
    }
  };

  const checkConnection = async () => {
    setActionLoading('connection');
    setNotice(null);
    try {
      const data = await invokeNotificationAdmin('connection');
      setConnection(data);
      setNotice({
        type: data.connected ? 'success' : 'error',
        text: data.connected ? 'Device Fonnte terhubung.' : (data.error || 'Device Fonnte belum terhubung.'),
      });
    } catch (error: any) {
      setNotice({ type: 'error', text: error?.message || 'Pengecekan device gagal.' });
    } finally {
      setActionLoading('');
    }
  };

  const updateSetting = (key: keyof Settings, value: boolean | string) => {
    setSettings((current) => ({ ...current, [key]: value }));
  };

  if (!['admin', 'administrator', 'superadmin'].includes(String(user?.role || '').toLowerCase())) {
    return <div className="p-6 text-red-600">Akses hanya untuk Admin.</div>;
  }

  const stats = [
    { key: 'sent', title: 'Sent', icon: CheckCircle2, color: 'text-emerald-600' },
    { key: 'pending', title: 'Pending', icon: Clock3, color: 'text-amber-600' },
    { key: 'failed', title: 'Failed', icon: XCircle, color: 'text-red-600' },
    { key: 'unknown', title: 'Unknown', icon: ShieldAlert, color: 'text-orange-600' },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 md:p-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <MessageCircle className="text-emerald-600" size={24} />
            <h1 className="text-2xl font-bold text-slate-900">WhatsApp Operational Notification</h1>
          </div>
          <p className="mt-1 text-sm text-slate-500">Konfigurasi Fonnte, status antrean, dan audit pengiriman R&amp;M Activity serta Backlog.</p>
        </div>
        <button onClick={loadDashboard} disabled={loading} className="inline-flex items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium hover:bg-slate-50 disabled:opacity-50">
          <RefreshCw size={16} className={loading ? 'animate-spin' : ''} /> Refresh
        </button>
      </div>

      {notice && (
        <div className={`rounded-lg border px-4 py-3 text-sm ${notice.type === 'success' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-red-200 bg-red-50 text-red-800'}`}>
          {notice.text}
        </div>
      )}

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map((stat) => {
          const Icon = stat.icon;
          return (
            <div key={stat.key} className="rounded-xl border bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-sm text-slate-500">{stat.title}</span>
                <Icon size={19} className={stat.color} />
              </div>
              <div className="mt-2 text-2xl font-bold tabular-nums">{loading ? '—' : (totals[stat.key] ?? 0).toLocaleString('id-ID')}</div>
            </div>
          );
        })}
      </section>

      <section className="grid grid-cols-1 gap-5 xl:grid-cols-[1.1fr_0.9fr]">
        <div className="space-y-4 rounded-xl border bg-white p-4 shadow-sm md:p-5">
          <div className="flex items-center gap-2">
            <Settings2 size={19} className="text-slate-600" />
            <h2 className="text-lg font-semibold">Notification Settings</h2>
          </div>
          <label className="flex items-center justify-between gap-4 rounded-lg border p-3">
            <div><div className="font-medium">WhatsApp Integration</div><div className="text-xs text-slate-500">Master switch pengiriman pesan eksternal</div></div>
            <input type="checkbox" checked={settings.whatsapp_enabled} onChange={(e) => updateSetting('whatsapp_enabled', e.target.checked)} className="h-5 w-5" />
          </label>
          <label className="flex items-center justify-between gap-4 rounded-lg border p-3">
            <div><div className="font-medium">R&amp;M Activity</div><div className="text-xs text-slate-500">Notifikasi saat laporan baru berhasil disimpan</div></div>
            <input type="checkbox" checked={settings.rm_activity_enabled} onChange={(e) => updateSetting('rm_activity_enabled', e.target.checked)} className="h-5 w-5" />
          </label>
          <label className="flex items-center justify-between gap-4 rounded-lg border p-3">
            <div><div className="font-medium">Backlog</div><div className="text-xs text-slate-500">Notifikasi saat backlog baru terdaftar dan menunggu validasi</div></div>
            <input type="checkbox" checked={settings.backlog_enabled} onChange={(e) => updateSetting('backlog_enabled', e.target.checked)} className="h-5 w-5" />
          </label>
          <div>
            <label className="mb-1 block text-sm font-medium">WhatsApp Group ID</label>
            <input
              value={settings.whatsapp_group_id || ''}
              onChange={(e) => updateSetting('whatsapp_group_id', e.target.value.trim())}
              placeholder="120363xxxxxxxxxxxx@g.us"
              className="w-full rounded-lg border px-3 py-2 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
            />
            <p className="mt-1 text-xs text-slate-500">Masukkan Group ID dari Fonnte. Device token tidak ditampilkan dan tidak disimpan di browser.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button onClick={saveSettings} disabled={saving} className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-700 disabled:opacity-50">
              {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} Simpan Pengaturan
            </button>
            <button onClick={checkConnection} disabled={actionLoading !== ''} className="inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50">
              {actionLoading === 'connection' ? <Loader2 size={16} className="animate-spin" /> : <Activity size={16} />} Check Device
            </button>
            <button onClick={() => runAction('test', 'test')} disabled={actionLoading !== '' || !settings.whatsapp_enabled || !settings.whatsapp_group_id} className="inline-flex items-center gap-2 rounded-lg border border-emerald-200 px-4 py-2 text-sm font-semibold text-emerald-700 hover:bg-emerald-50 disabled:opacity-50">
              {actionLoading === 'test' ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />} Test Notification
            </button>
          </div>
          {connection && (
            <div className={`rounded-lg border p-3 text-sm ${connection.connected ? 'border-emerald-200 bg-emerald-50' : 'border-amber-200 bg-amber-50'}`}>
              <div className="font-semibold">Fonnte Device: {connection.connected ? 'Connected' : 'Disconnected / Not Valid'}</div>
              {connection.device && <div>Device: {connection.device}</div>}
              {connection.package && <div>Package: {connection.package}</div>}
              {connection.quota !== undefined && <div>Quota: {connection.quota}</div>}
              {connection.expired && <div>Expired: {connection.expired}</div>}
              {connection.error && <div>{connection.error}</div>}
            </div>
          )}
        </div>

        <div className="space-y-4 rounded-xl border bg-white p-4 shadow-sm md:p-5">
          <div className="flex items-center gap-2">
            <Activity size={19} className="text-slate-600" />
            <h2 className="text-lg font-semibold">Worker Control</h2>
          </div>
          <p className="text-sm leading-6 text-slate-600">Worker otomatis dipanggil oleh Supabase Cron setiap menit. Tombol di bawah digunakan untuk menjalankan pemrosesan antrean secara manual saat testing.</p>
          <button onClick={() => runAction('run-worker', 'run-worker')} disabled={actionLoading !== ''} className="inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50">
            {actionLoading === 'run-worker' ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />} Run Worker Now
          </button>
          <div className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
            <strong>Catatan:</strong> status <code>Accepted</code> berarti Fonnte menerima request. Status <code>Sent</code> hanya diberikan setelah callback status Fonnte diterima. Status <code>Unknown</code> tidak boleh di-retry otomatis karena berpotensi menyebabkan pesan ganda.
          </div>
        </div>
      </section>

      <section className="overflow-hidden rounded-xl border bg-white shadow-sm">
        <div className="flex flex-col gap-2 border-b p-4 md:flex-row md:items-center md:justify-between">
          <div>
            <h2 className="text-lg font-semibold">Notification Delivery Log</h2>
            <p className="text-xs text-slate-500">100 event terakhir. Preview pesan disimpan untuk audit; token tidak pernah ditampilkan.</p>
          </div>
          <span className="text-xs text-slate-500">Total rows shown: {events.length}</span>
        </div>
        {loading ? (
          <div className="flex items-center justify-center gap-2 p-10 text-slate-500"><Loader2 className="animate-spin" size={18} /> Loading...</div>
        ) : events.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">Belum ada event notifikasi. Event pertama akan muncul setelah pengaturan aktif dan transaksi baru berhasil disimpan.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-[1050px] w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr><th className="px-4 py-3">Created</th><th className="px-4 py-3">Event</th><th className="px-4 py-3">Reference</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Attempts</th><th className="px-4 py-3">Fonnte Status / Error</th><th className="px-4 py-3">Action</th></tr>
              </thead>
              <tbody className="divide-y">
                {events.map((event) => (
                  <tr key={event.id} className="align-top hover:bg-slate-50">
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600">{formatDate(event.created_at)}</td>
                    <td className="px-4 py-3"><div className="font-medium">{event.event_type}</div><div className="mt-1 max-w-xs truncate text-xs text-slate-400">{event.destination_group}</div></td>
                    <td className="px-4 py-3"><div className="max-w-[180px] truncate font-mono text-xs">{event.reference_id || 'Test Event'}</div><div className="mt-1 text-xs text-slate-400">{event.id.slice(0, 8)}</div></td>
                    <td className="px-4 py-3"><span className={`rounded-full px-2 py-1 text-xs font-semibold ${statusStyle[event.status] || statusStyle.skipped}`}>{event.status}</span></td>
                    <td className="px-4 py-3 tabular-nums">{event.attempt_count}/{event.max_attempts}</td>
                    <td className="max-w-[300px] px-4 py-3 text-xs"><div>{event.fonnte_status || '-'}</div>{event.error_message && <div className="mt-1 text-red-600">{event.error_message}</div>}{event.sent_at && <div className="mt-1 text-slate-400">Sent: {formatDate(event.sent_at)}</div>}</td>
                    <td className="px-4 py-3">{event.status === 'failed' && <button onClick={() => runAction(`retry-${event.id}`, 'retry', { event_id: event.id })} disabled={actionLoading !== ''} className="rounded-md border px-2.5 py-1.5 text-xs font-semibold hover:bg-slate-100 disabled:opacity-50">{actionLoading === `retry-${event.id}` ? 'Retrying...' : 'Retry'}</button>}{event.status === 'unknown' && <span className="text-xs text-orange-700">Reconcile first</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs leading-5 text-slate-600">
        <strong>Security:</strong> Fonnte Device Token, Worker Secret, dan Webhook Secret berada di Supabase Edge Function Secrets. Halaman ini hanya mengakses konfigurasi non-secret melalui endpoint server-side yang memverifikasi role Admin.
      </div>
    </div>
  );
}
