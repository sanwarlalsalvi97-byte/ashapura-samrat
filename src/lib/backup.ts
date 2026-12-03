import { readAll } from "@/lib/read-all";
import { supabase } from "@/integrations/supabase/client";

const TABLES = [
  "workers",
  "office_locations",
  "attendance",
  "worker_expenses",
  "cashbook",
  "brick_stock",
  "contractors",
  "payment_history",
  "material_entries",
  "attendance_logs",
] as const;

export type BackupPayload = {
  version: 1;
  app: "AshapuraSamrat";
  createdAt: string;
  user: { id: string; email: string | null };
  data: Record<string, any[]>;
  preferences: Record<string, string | null>;
  storageFiles?: string;
};

const PREF_KEYS = [
  "hajiri-lang",
  "hajiri-default-rate",
  "hajiri-theme",
  "hajiri-font-size",
  "hajiri-work-time",
  "hajiri-grouping",
  "hajiri-material-stock",
];
const LEGACY_SITES_PREF = "ashapura-samrat-sites-v2";

export function backupFilename(now = new Date()) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `AshapuraSamrat_Backup_${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}-${pad(now.getMinutes())}.json`;
}

export async function buildBackup(): Promise<BackupPayload> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Not signed in");
  
  const data: Record<string, any[]> = {};
  for (const t of TABLES) {
    data[t] = await readAll(() => supabase.from(t).select("*").eq("user_id", user.id).order("id"));
  }

  // Sites live in cloud (public.sites); stored separately, merged (never replaced) on restore.
  data.sites = await readAll(() => supabase.from("sites").select("name,owner_name,is_active,created_at").eq("user_id", user.id).order("id"));
  const { data: current } = await supabase.auth.getUser();
  if (current.user?.id !== user.id) throw new Error("बैकअप के दौरान खाता बदल गया। फ़ाइल नहीं बनाई गई।");

  const preferences: Record<string, string | null> = {};
  PREF_KEYS.forEach((k) => (preferences[k] = localStorage.getItem(k)));

  return {
    version: 1,
    app: "AshapuraSamrat",
    createdAt: new Date().toISOString(),
    user: { id: user.id, email: user.email ?? null },
    data,
    preferences,
    storageFiles: "फोटो/GPS फोटो के केवल संदर्भ हैं; फोटो फाइलें इस JSON बैकअप में शामिल नहीं हैं।",
  };
}

/* ---------------- AES-GCM encryption with password (PBKDF2) ---------------- */

async function deriveKey(password: string, salt: Uint8Array): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    enc.encode(password),
    { name: "PBKDF2" },
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: salt as BufferSource, iterations: 150_000, hash: "SHA-256" },
    keyMaterial,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

function fromB64(b64: string): Uint8Array {
  const s = atob(b64);
  const a = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i);
  return a;
}

export async function encryptBackup(payload: BackupPayload, _password?: string): Promise<string> {
  const envelope = {
    format: "AshapuraSamrat-Backup-v1",
    createdAt: payload.createdAt,
    counts: Object.fromEntries(Object.entries(payload.data).map(([k, v]) => [k, v.length])),
    encrypted: false,
    payload,
  };
  return JSON.stringify(envelope, null, 2);
}

export async function decryptBackup(fileText: string, password: string = ""): Promise<BackupPayload> {
  const env = JSON.parse(fileText);
  if (!env) throw new Error("Invalid backup file");

  if (env.format === "AshapuraSamrat-Backup-v1" && env.payload?.app === "AshapuraSamrat") {
    return env.payload as BackupPayload;
  }

  if (env.app === "AshapuraSamrat" && env.version === 1) {
    return env as BackupPayload;
  }

  if (env.format === "AshapuraSamrat-EncryptedBackup-v1") {
    if (!password) throw new Error("यह पुराना एन्क्रिप्टेड बैकअप है — पासवर्ड ज़रूरी है / Legacy encrypted backup — password required");
    const salt = fromB64(env.salt);
    const iv = fromB64(env.iv);
    const ct = fromB64(env.ciphertext);
    const key = await deriveKey(password, salt);
    try {
      const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: iv as BufferSource }, key, ct as BufferSource);
      const text = new TextDecoder().decode(pt);
      const payload = JSON.parse(text) as BackupPayload;
      if (payload?.app !== "AshapuraSamrat") throw new Error("Corrupt backup");
      return payload;
    } catch {
      throw new Error("गलत पासवर्ड या फ़ाइल खराब है / Wrong password or corrupted file");
    }
  }
  throw new Error("Invalid backup file");
}

export function previewEnvelope(fileText: string): { createdAt?: string; counts?: Record<string, number>; encrypted: boolean } {
  try {
    const env = JSON.parse(fileText);
    if (env?.format === "AshapuraSamrat-Backup-v1") {
      return { createdAt: env.createdAt, counts: env.counts, encrypted: false };
    }
    if (env?.format === "AshapuraSamrat-EncryptedBackup-v1") {
      return { createdAt: env.createdAt, counts: env.counts, encrypted: true };
    }
    if (env?.app === "AshapuraSamrat") {
      const counts: Record<string, number> = {};
      Object.entries(env.data || {}).forEach(([k, v]) => (counts[k] = (v as any[]).length));
      return { createdAt: env.createdAt, counts, encrypted: false };
    }
  } catch {}
  return { encrypted: false };
}

/** Restores user data securely using the database function. */
export async function restoreBackup(payload: BackupPayload): Promise<void> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Not signed in");

  if (payload?.app !== "AshapuraSamrat" || payload.version !== 1 || !payload.data) {
    throw new Error("बैकअप फ़ाइल का स्वरूप गलत है");
  }
  if (payload.user?.id !== user.id) {
    throw new Error("यह बैकअप दूसरे अकाउंट का है");
  }

  for (const table of TABLES) {
    const current = await readAll(() => supabase.from(table).select("id").eq("user_id", user.id).order("id"));
    const backupIds = new Set((payload.data[table] || []).map((r) => r.id));
    if (current.some((row) => !backupIds.has(row.id))) throw new Error(`${table}: पुराने बैकअप से वर्तमान रिकॉर्ड हट सकते हैं। सुरक्षित merge रीस्टोर उपलब्ध होने तक रीस्टोर रोका गया।`);
  }
  const { data: stillSignedIn } = await supabase.auth.getUser();
  if (stillSignedIn.user?.id !== user.id) throw new Error("खाता बदल गया; रीस्टोर रोक दिया गया।");

  // Merge sites
  const backupSites: { name: string; location?: string }[] = [];
  for (const r of payload.data?.sites || []) {
    if (r && typeof r.name === "string") backupSites.push({ name: r.name, location: r.owner_name || "" });
  }
  
  const legacyPref = payload.preferences?.[LEGACY_SITES_PREF];
  if (legacyPref) {
    try {
      const arr = JSON.parse(legacyPref);
      if (Array.isArray(arr)) {
        for (const s of arr) {
          if (s && typeof s.name === "string") backupSites.push({ name: s.name, location: s.location || "" });
        }
      }
    } catch { /* ignore */ }
  }

  // Include legacy site names in the same database transaction, not a later write.
  const data = {
    ...payload.data,
    sites: backupSites.map((s) => ({ name: s.name, owner_name: s.location || "" })),
  };
  const { error } = await supabase.rpc("restore_user_data", {
    backup_json: JSON.parse(JSON.stringify({ ...payload, data })),
  });
  if (error) throw new Error(`रीस्टोर असफल: ${error.message}`);

  // Device preferences are not transactional database records; restore only known keys.
  try {
    for (const k of PREF_KEYS) {
      const v = payload.preferences?.[k];
      if (typeof v === "string") localStorage.setItem(k, v);
    }
  } catch {
    throw new Error("Cloud डेटा रीस्टोर हो गया, लेकिन फ़ोन की सेटिंग्स नहीं बदलीं। दोबारा डेटा रीस्टोर करना आवश्यक नहीं है।");
  }
  const { refreshSites } = await import("./sites");
  await refreshSites();
}

export async function downloadText(filename: string, text: string): Promise<void> {
  const { saveTextFile } = await import("./native");
  await saveTextFile(filename, text, "application/json");
}

let backupAccount: string | null = null;
export function setBackupAccount(uid: string | null) {
  if (backupAccount === uid) return;
  backupAccount = uid;
  localStorage.removeItem("last-backup-at");
  localStorage.removeItem("auto-backup-last-run");
  if (uid) {
    const at = localStorage.getItem(`last-backup-at:${uid}`);
    if (at) localStorage.setItem("last-backup-at", at);
  }
}
export async function markBackupCompleted(expectedOwner: string): Promise<void> {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user || auth.user.id !== backupAccount || auth.user.id !== expectedOwner) throw new Error("खाता बदल गया; बैकअप स्थिति नहीं बदली गई।");
  const at = new Date().toISOString();
  localStorage.setItem(`last-backup-at:${auth.user.id}`, at);
  localStorage.setItem("last-backup-at", at);
  window.dispatchEvent(new CustomEvent("auto-backup-completed", { detail: { at } }));
}

const PENDING_KEY = "pending-backup-v1";
export function savePendingBackup(text: string, name: string) {
  const envelope = JSON.parse(text);
  const uid: string | undefined = envelope.payload?.user?.id ?? envelope.user?.id;
  if (!uid || (backupAccount && backupAccount !== uid)) throw new Error("बैकअप का खाता नहीं मिला।");
  localStorage.setItem(`${PENDING_KEY}:${uid}`, JSON.stringify({ text, name, at: Date.now() }));
}
export function readPendingBackup(): { text: string; name: string; at: number } | null {
  if (!backupAccount) return null;
  try {
    const raw = localStorage.getItem(`${PENDING_KEY}:${backupAccount}`) || localStorage.getItem(PENDING_KEY);
    if (!raw || localStorage.getItem(`${PENDING_KEY}:done:${backupAccount}`) === raw) return null;
    const pending = JSON.parse(raw);
    const envelope = JSON.parse(pending.text);
    return (envelope.payload?.user?.id ?? envelope.user?.id) === backupAccount ? pending : null;
  } catch { return null; }
}
export function clearPendingBackup(expectedText?: string) {
  if (!backupAccount) return;
  const pending = readPendingBackup();
  if (!pending || (expectedText && pending.text !== expectedText)) return;
  const legacy = localStorage.getItem(PENDING_KEY);
  if (legacy) localStorage.setItem(`${PENDING_KEY}:done:${backupAccount}`, legacy);
  localStorage.removeItem(`${PENDING_KEY}:${backupAccount}`);
}
export function backupOwner(text: string): string {
  const envelope = JSON.parse(text);
  const uid = envelope.payload?.user?.id ?? envelope.user?.id;
  if (typeof uid !== "string") throw new Error("बैकअप का खाता नहीं मिला।");
  return uid;
}
