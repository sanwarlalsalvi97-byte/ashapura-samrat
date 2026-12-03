// Per-account retryable patches. Legacy records are read only for their explicit owner.
import { supabase } from "@/integrations/supabase/client";
import type { AttendanceInsert } from "@/lib/supabase-helpers";

const LEGACY_KEY = "hajiri-offline-queue-v1";
type Patch = Omit<AttendanceInsert, "status"> & { status?: AttendanceInsert["status"] };
export type QueuedAttendance = { id: string; payload: Patch; queuedAt: number; revision?: string };
let owner: string | null = null;
const listeners = new Set<() => void>();
const key = (uid: string) => `hajiri-offline-queue-v2:${uid}`;
const notify = () => listeners.forEach((fn) => fn());
export function setQueueUser(uid: string | null) { if (owner !== uid) { owner = uid; notify(); } }
function parse(storageKey: string): QueuedAttendance[] {
  try { const value = JSON.parse(localStorage.getItem(storageKey) || "[]"); return Array.isArray(value) ? value : []; }
  catch { throw new Error("ऑफलाइन हाजिरी पढ़ी नहीं गई; स्थानीय डेटा नहीं बदला गया।"); }
}
function readQueue(uid: string): QueuedAttendance[] {
  const current = parse(key(uid)).filter((r) => r.payload?.user_id === uid);
  const legacy = parse(LEGACY_KEY).filter((r) => r.payload?.user_id === uid && !current.some((c) => c.id === r.id));
  // Keep the original legacy copy; remember successful legacy IDs per owner.
  const done: string[] = JSON.parse(localStorage.getItem(`${key(uid)}:legacy-done`) || "[]");
  return [...legacy.filter((r) => !done.includes(r.id)), ...current];
}
function writeQueue(uid: string, items: QueuedAttendance[]) {
  localStorage.setItem(key(uid), JSON.stringify(items));
  notify();
}
export function subscribeQueue(cb: () => void) { listeners.add(cb); return () => listeners.delete(cb); }
export function getQueue() { return owner ? readQueue(owner) : []; }
export function getQueueCount() { return getQueue().length; }
const SIMULATE_OFFLINE_KEY = "hajiri-simulate-offline";
export function isSimulatedOffline() { return localStorage.getItem(SIMULATE_OFFLINE_KEY) === "1"; }
export function setSimulatedOffline(on: boolean) {
  if (on) localStorage.setItem(SIMULATE_OFFLINE_KEY, "1"); else localStorage.removeItem(SIMULATE_OFFLINE_KEY);
  notify();
}
export function isOnline() { return !isSimulatedOffline() && (typeof navigator === "undefined" || navigator.onLine); }
export function enqueueAttendance(payload: Patch) {
  if (!owner || payload.user_id !== owner) throw new Error("हाजिरी के खाते का मिलान नहीं हुआ।");
  const items = readQueue(owner);
  const id = `${payload.worker_id}__${payload.date}`;
  const old = items.find((r) => r.id === id);
  const patch = Object.fromEntries(Object.entries(payload).filter(([, value]) => value !== undefined));
  const next = { ...old?.payload, ...patch } as Patch;
  writeQueue(owner, [...items.filter((r) => r.id !== id), { id, payload: next, queuedAt: Date.now(), revision: crypto.randomUUID() }]);
}

/** Update only supplied fields: an omitted advance must not become its INSERT default. */
export async function persistAttendance(payload: Patch) {
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError) throw authError;
  if (auth.user?.id !== payload.user_id) throw new Error("हाजिरी सेव करने से पहले अपने खाते में लॉगिन करें।");
  const worker = await supabase.from("workers").select("id").eq("id", payload.worker_id).eq("user_id", payload.user_id).maybeSingle();
  if (worker.error || !worker.data) throw new Error("यह मजदूर आपके खाते का नहीं है।");
  const { data: existing, error: readError } = await supabase.from("attendance").select("id").eq("user_id", payload.user_id).eq("worker_id", payload.worker_id).eq("date", payload.date).maybeSingle();
  if (readError) throw readError;
  const { data: current } = await supabase.auth.getSession();
  if (current.session?.user.id !== payload.user_id) throw new Error("खाता बदल गया; हाजिरी नहीं भेजी गई।");
  let { data, error } = existing
    ? await supabase.from("attendance").update(payload).eq("id", existing.id).eq("user_id", payload.user_id).select().single()
    : await supabase.from("attendance").insert({ ...payload, status: payload.status ?? "Absent" }).select().single();
  if (!existing && error?.code === "23505") {
    const retry = await supabase.from("attendance").update(payload).eq("user_id", payload.user_id).eq("worker_id", payload.worker_id).eq("date", payload.date).select().single();
    data = retry.data; error = retry.error;
  }
  if (error) throw error;
  return data;
}
let flushing = false;
export async function flushQueue(): Promise<{ ok: number; failed: number }> {
  if (flushing || !isOnline()) return { ok: 0, failed: 0 };
  const { data: auth, error } = await supabase.auth.getUser();
  if (error || !auth.user) return { ok: 0, failed: 0 };
  if (flushing) return { ok: 0, failed: 0 };
  const uid = auth.user.id;
  setQueueUser(uid);
  flushing = true;
  let ok = 0, failed = 0;
  try {
    const snapshot = readQueue(uid);
    for (const item of snapshot) {
      if (owner !== uid) break;
      try {
        await persistAttendance(item.payload);
        const latest = readQueue(uid);
        const remaining = latest.filter((r) => r.id !== item.id || r.revision !== item.revision || r.queuedAt !== item.queuedAt);
        const doneKey = `${key(uid)}:legacy-done`;
        const done: string[] = JSON.parse(localStorage.getItem(doneKey) || "[]");
        localStorage.setItem(doneKey, JSON.stringify([...new Set([...done, item.id])]));
        writeQueue(uid, remaining);
        ok++;
      } catch { failed++; }
    }
    if (ok) window.dispatchEvent(new Event("attendance-updated"));
    return { ok, failed };
  } finally { flushing = false; }
}
// No authenticated storage is shared across accounts, including initial startup.
supabase.auth.onAuthStateChange((_event, session) => setQueueUser(session?.user.id ?? null));
