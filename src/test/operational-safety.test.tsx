import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
const state = vi.hoisted(() => ({ uid: "a" as string | null, row: null as Record<string, unknown> | null, failure: false, write: vi.fn(), roles: [] as string[], onWrite: null as (() => void) | null }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {
  auth: {
    getUser: async () => ({ data: { user: state.uid ? { id: state.uid } : null }, error: null }),
    getSession: async () => ({ data: { session: state.uid ? { user: { id: state.uid } } : null } }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe: vi.fn() } } }),
  },
  from: (table: string) => {
    let patch: Record<string, unknown> | undefined;
    const result = () => {
      if (state.failure) return { data: null, error: { message: "network failure" } };
      if (patch) { state.write(patch); state.row = { ...state.row, ...patch, id: "row" }; state.onWrite?.(); }
      return { data: table === "user_roles" ? state.roles.map((role) => ({ role })) : table === "workers" ? { id: "w" } : state.row, error: null };
    };
    const q = { select: () => q, eq: () => q, order: () => q,
      maybeSingle: async () => result(), single: async () => result(),
      insert: (p: Record<string, unknown>) => { patch = p; return q; },
      update: (p: Record<string, unknown>) => { patch = p; return q; },
      then: (resolve: (r: unknown) => unknown) => Promise.resolve(result()).then(resolve),
    };
    return q;
  },
} }));
import { enqueueAttendance, flushQueue, getQueue, persistAttendance, setQueueUser } from "@/lib/offline-queue";
import { calcHours, splitOT } from "@/lib/work-hours";
import { approvedPunchTimes } from "@/lib/punch-attendance";
import { appLinkRoute } from "@/lib/app-link-route";
import { parseIntegerRupees } from "@/lib/currency";
import { RoleProvider, useRole } from "@/lib/roles";
import { linkWorkerAccount } from "@/lib/worker-link";
const patch = () => ({ user_id: "a", worker_id: "w", date: "2026-11-18", status: "Present" as const });
beforeEach(() => { cleanup(); localStorage.clear(); state.uid = "a"; state.failure = false; state.row = null; state.onWrite = null; state.write.mockClear(); state.roles = []; setQueueUser("a"); });
describe("attendance patches and owner queues", () => {
  it("keeps a same-day advance when only attendance is changed", async () => {
    state.row = { id: "row", advance: 250, status: "Half-Day" };
    await persistAttendance(patch());
    expect(state.row?.advance).toBe(250);
    expect(state.row?.status).toBe("Present");
  });
  it("an advance without attendance cannot create Present or full-day wages", async () => {
    await persistAttendance({ user_id: "a", worker_id: "w", date: "2026-11-18", advance: 250 });
    expect(state.row?.status).toBe("Absent");
    expect(state.row?.advance).toBe(250);
  });
  it("advance edits preserve Half-Day and overtime", async () => {
    state.row = { id: "row", status: "Half-Day", overtime_hours: 2 };
    await persistAttendance({ user_id: "a", worker_id: "w", date: "2026-11-18", advance: 100 });
    expect(state.row?.status).toBe("Half-Day");
    expect(state.row?.overtime_hours).toBe(2);
  });
  it("deduplicates patches and preserves older patch information", () => {
    enqueueAttendance({ ...patch(), advance: 150 });
    enqueueAttendance({ ...patch(), status: "Half-Day" });
    expect(getQueue()).toHaveLength(1);
    expect(getQueue()[0].payload.advance).toBe(150);
  });
  it("never exposes account A's queue to B", () => {
    enqueueAttendance(patch()); setQueueUser("b");
    expect(getQueue()).toEqual([]);
    expect(() => enqueueAttendance(patch())).toThrow();
    setQueueUser("a"); expect(getQueue()).toHaveLength(1);
  });
  it("keeps failed records and can retry without a duplicate", async () => {
    enqueueAttendance(patch()); state.failure = true;
    expect(await flushQueue()).toEqual({ ok: 0, failed: 1 });
    expect(getQueue()).toHaveLength(1);
    state.failure = false;
    expect(await flushQueue()).toEqual({ ok: 1, failed: 0 });
    expect(getQueue()).toHaveLength(0);
    expect(await flushQueue()).toEqual({ ok: 0, failed: 0 });
    expect(state.write).toHaveBeenCalledTimes(1);
  });
  it("keeps newer changes arriving while the old snapshot syncs", async () => {
    enqueueAttendance(patch());
    state.onWrite = () => { state.onWrite = null; enqueueAttendance({ ...patch(), status: "Half-Day" }); };
    await flushQueue();
    expect(getQueue()).toHaveLength(1);
    expect(getQueue()[0].payload.status).toBe("Half-Day");
    await flushQueue();
    expect(state.row?.status).toBe("Half-Day");
    expect(getQueue()).toHaveLength(0);
  });
  it("preserves the legacy copy and only reads its explicit owner", () => {
    const raw = JSON.stringify([{ id: "w__2026-11-18", payload: patch(), queuedAt: 1 }]);
    localStorage.setItem("hajiri-offline-queue-v1", raw);
    setQueueUser("b"); expect(getQueue()).toEqual([]);
    setQueueUser("a"); expect(getQueue()).toHaveLength(1);
    expect(localStorage.getItem("hajiri-offline-queue-v1")).toBe(raw);
  });
  it("cannot send a patch for another user", async () => {
    state.uid = "b";
    await expect(persistAttendance(patch())).rejects.toThrow();
    expect(state.write).not.toHaveBeenCalled();
  });
});
it("22:00 to 06:00 is eight hours, not zero", () => { expect(calcHours("22:00", "06:00")).toBe(8); expect(splitOT(calcHours("22:00", "08:00"))).toEqual({ regular: 8, overtime: 2 }); });
it("invalid or identical times do not invent a 24-hour shift", () => { expect(calcHours("wrong", "06:00")).toBe(0); expect(calcHours("06:00", "06:00")).toBe(0); });
it("pending and rejected punches do not count as attendance", () => {
  expect(approvedPunchTimes([{ attendance_type: "in", logged_at: "2026-11-18T04:00:00Z", review_status: "rejected" }]).status).toBe("Absent");
  expect(approvedPunchTimes([{ attendance_type: "in", logged_at: "2026-11-18T04:00:00Z", review_status: "pending" }]).status).toBe("Absent");
});
it("approved in/out count and a rejected OUT cannot add overtime", () => {
  const logs = [{ attendance_type: "in", logged_at: "2026-11-18T16:30:00Z", review_status: "approved" }, { attendance_type: "out", logged_at: "2026-11-19T02:30:00Z", review_status: "approved" }];
  expect(approvedPunchTimes(logs)).toMatchObject({ status: "Present", total_hours: 10, overtime_hours: 2 });
  expect(approvedPunchTimes([logs[0], { ...logs[1], review_status: "rejected" }])).toMatchObject({ status: "Present", out_time: null, overtime_hours: 0 });
});
it.each(["https://evil.example/app", "https://ashapurapro.com.evil.example/app", "https://ashapurapro.com/app#access_token=fake&refresh_token=fake", "ashapurasamrat://google-auth#access_token=fake", "https://ashapurapro.com/app?code=fake"])("rejects untrusted session link %s", (url) => { expect(appLinkRoute(url)).toBeNull(); });
it("accepts verified host navigation without taking a login session", () => { expect(appLinkRoute("https://ashapurapro.com/app")).toBe("/app"); });
it.each(["250.75", "100.50", "0.75"])("does not silently truncate decimal ₹%s in integer tables", (s) => { expect(() => parseIntegerRupees(s)).toThrow("दशमलव"); });
it("keeps an exact integer amount and rejects invalid numbers", () => { expect(parseIntegerRupees("250.00")).toBe(250); expect(() => parseIntegerRupees("250x")).toThrow(); });
function Permissions() { const r = useRole(); return <div>{r.loading ? "loading" : `${r.role}:${r.isAdmin}:${r.readOnly}`}</div>; }
it("missing role is read-only and never inserts an Admin role", async () => { render(<RoleProvider><Permissions /></RoleProvider>); expect(await screen.findByText("null:false:true")).toBeTruthy(); expect(state.write).not.toHaveBeenCalled(); });
it("staff is not Admin", async () => { state.roles = ["staff"]; render(<RoleProvider><Permissions /></RoleProvider>); expect(await screen.findByText("staff:false:true")).toBeTruthy(); });
it("phone and worker code alone cannot claim a worker in the app", async () => { expect((await linkWorkerAccount("1001", "1234567890")).ok).toBe(false); expect(state.write).not.toHaveBeenCalled(); });

import SiteWiseReport from "@/components/SiteWiseReport";
it("site attendance counts Present plus Half-Day as 1.5, not zero", () => {
  cleanup();
  render(<SiteWiseReport att={[{ status: "Present", site_name: "साइट" }, { status: "Half-Day", site_name: "साइट" }, { status: "Absent", site_name: "साइट" }]} cash={[]} exp={[]} pay={[]} workers={[]} monthLabel="नवंबर" siteFilter="__all__" onSiteFilterChange={() => {}} />);
  expect(screen.getByText("1.5 दिन")).toBeTruthy();
});

import AppErrorBoundary from "@/components/AppErrorBoundary";
it("an uncontrolled screen crash has a recoverable boundary", () => {
  cleanup();
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  function Crash(): never { throw new Error("screen crashed"); }
  render(<AppErrorBoundary><Crash /></AppErrorBoundary>);
  expect(screen.getByRole("alert")).toBeTruthy();
  log.mockRestore();
});
