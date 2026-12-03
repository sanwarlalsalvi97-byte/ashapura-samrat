import { createContext, useContext, useEffect, useState, useRef, type ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";

export type AppRole = "admin" | "worker" | "staff";

const PENDING_ROLE_KEY = "pending_signup_role";

export function setPendingSignupRole(role: "admin" | "worker") {
  try { localStorage.setItem(PENDING_ROLE_KEY, role); } catch { /* ignore */ }
}

interface RoleCtx {
  role: AppRole | null;
  isAdmin: boolean;
  isWorker: boolean;
  /** Worker accounts are strictly read-only. */
  readOnly: boolean;
  loading: boolean;
  reload: () => void;
}

const Ctx = createContext<RoleCtx>({
  role: null,
  isAdmin: false,
  isWorker: false,
  readOnly: true,
  loading: true,
  reload: () => {},
});

export function RoleProvider({ children }: { children: ReactNode }) {
  const [role, setRole] = useState<AppRole | null>(null);
  const [loading, setLoading] = useState(true);
  const request = useRef(0);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      const version = ++request.current;
      setLoading(true);
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { if (!cancelled && version === request.current) { setRole(null); setLoading(false); } return; }

      const { data, error } = await supabase.from("user_roles").select("role").eq("user_id", user.id);
      const roles = error ? [] : (data || []).map((r) => r.role);

      if (cancelled || version !== request.current) return;
      setRole(roles.includes("admin") ? "admin" : roles.includes("worker") ? "worker" : roles.includes("staff") ? "staff" : null);
      setLoading(false);
    };

    void load();

    // Re-resolve the role whenever the auth session changes (sign-in / sign-out),
    // otherwise a worker signing in keeps the default admin (editable) UI.
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") {
        request.current++;
        if (!cancelled) { setRole(null); setLoading(false); }
        return;
      }
      if (event === "SIGNED_IN" || event === "INITIAL_SESSION" || event === "USER_UPDATED") {
        request.current++;
        setRole(null);
        setLoading(true);
        // defer to avoid calling supabase inside the auth callback
        setTimeout(() => { if (!cancelled) void load(); }, 0);
      }
    });

    return () => { cancelled = true; sub.subscription.unsubscribe(); };
  }, [tick]);


  const isWorker = role === "worker";
  return (
    <Ctx.Provider
      value={{
        role,
        isAdmin: role === "admin",
        isWorker,
        readOnly: role !== "admin",
        loading,
        reload: () => setTick((t) => t + 1),
      }}
    >
      {children}
    </Ctx.Provider>
  );
}

export function useRole() {
  return useContext(Ctx);
}
