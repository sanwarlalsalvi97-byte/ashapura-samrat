import { beforeEach, describe, expect, it, vi } from "vitest";
const mock = vi.hoisted(() => ({ rpc: vi.fn(), refresh: vi.fn(), from: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {
  auth: { getUser: async () => ({ data: { user: { id: "owner", email: null } } }) },
  rpc: mock.rpc, from: mock.from,
} }));
vi.mock("@/lib/sites", () => ({ refreshSites: mock.refresh }));
import { buildBackup, restoreBackup, markBackupCompleted, setBackupAccount, savePendingBackup, readPendingBackup, type BackupPayload } from "@/lib/backup";
const payload = (): BackupPayload => ({ version: 1, app: "AshapuraSamrat", createdAt: "2026-11-02", user: { id: "owner", email: null }, data: { workers: [], sites: [{ name: "साइट", owner_name: "राम" }] }, preferences: { "hajiri-lang": "hi" } });
const eq = vi.fn();
const range = vi.fn();
const query = { select: () => query, eq, order: () => query, range };
beforeEach(() => { vi.clearAllMocks(); localStorage.clear(); mock.rpc.mockResolvedValue({ error: null }); eq.mockReturnValue(query); range.mockResolvedValue({ data: [], error: null }); mock.from.mockReturnValue(query); });
describe("backup integration", () => {
  it("backs up material, punch rows and their office dependencies with owner filtering", async () => {
    const result = await buildBackup();
    for (const table of ["material_entries", "attendance_logs", "office_locations"]) {
      expect(mock.from).toHaveBeenCalledWith(table);
      expect(result.data[table]).toEqual([]);
    }
    expect(eq.mock.calls.every(([key, id]) => key === "user_id" && id === "owner")).toBe(true);
  });
  it("sends sites through the single restore transaction and refreshes after success", async () => {
    await restoreBackup(payload());
    expect(mock.rpc).toHaveBeenCalledTimes(1);
    expect(mock.rpc).toHaveBeenCalledWith("restore_user_data", { backup_json: expect.objectContaining({ data: expect.objectContaining({ sites: [{ name: "साइट", owner_name: "राम" }] }) }) });
    expect(mock.refresh).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem("hajiri-lang")).toBe("hi");
  });
  it("does not change preferences or refresh when the transaction fails", async () => {
    mock.rpc.mockResolvedValue({ error: { message: "invalid reference" } });
    await expect(restoreBackup(payload())).rejects.toThrow("invalid reference");
    expect(localStorage.getItem("hajiri-lang")).toBeNull();
    expect(mock.refresh).not.toHaveBeenCalled();
  });
  it("rejects another owner before any restore request", async () => {
    const p = payload(); p.user.id = "other";
    await expect(restoreBackup(p)).rejects.toThrow();
    expect(mock.rpc).not.toHaveBeenCalled();
  });
});
it("blocks an older backup that would delete a current worker", async () => {
  range.mockResolvedValueOnce({ data: [{ id: "new-worker" }], error: null });
  await expect(restoreBackup(payload())).rejects.toThrow("वर्तमान रिकॉर्ड");
  expect(mock.rpc).not.toHaveBeenCalled();
});
it("fails backup on a read error, rather than emitting empty records", async () => {
  range.mockResolvedValueOnce({ data: null, error: { message: "read failure" } });
  await expect(buildBackup()).rejects.toThrow("read failure");
});

it("successful backup time is not set by building a backup", async () => {
  setBackupAccount("owner");
  await buildBackup();
  expect(localStorage.getItem("last-backup-at")).toBeNull();
  await markBackupCompleted("owner");
  expect(localStorage.getItem("last-backup-at:owner")).not.toBeNull();
});
it("pending backups cannot be read by another account", () => {
  setBackupAccount("owner");
  savePendingBackup(JSON.stringify(payload()), "file.json");
  expect(readPendingBackup()?.name).toBe("file.json");
  setBackupAccount("other");
  expect(readPendingBackup()).toBeNull();
  expect(localStorage.getItem("last-backup-at")).toBeNull();
  setBackupAccount("owner");
  expect(readPendingBackup()?.name).toBe("file.json");
});
it("backs up 1001 records without truncation and declares photo references only", async () => {
  range.mockResolvedValueOnce({ data: Array.from({ length: 1000 }, (_, i) => ({ id: `w${i}` })), error: null });
  range.mockResolvedValueOnce({ data: [{ id: "w1000" }], error: null });
  const result = await buildBackup();
  expect(result.data.workers).toHaveLength(1001);
  expect(result.storageFiles).toContain("फोटो फाइलें");
});

it("a completed upload for an old account cannot mark another account's backup successful", async () => {
  setBackupAccount("owner");
  await expect(markBackupCompleted("other")).rejects.toThrow("खाता बदल");
  expect(localStorage.getItem("last-backup-at")).toBeNull();
});
