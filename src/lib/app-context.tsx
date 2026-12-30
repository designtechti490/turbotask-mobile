import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type PropsWithChildren,
} from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "./supabase";
import { removePushToken } from "./push";
import {
  getEffectivePlan,
  type PlanTier,
  type WorkspaceSubscription,
} from "./plans";

export type Workspace = { id: string; name: string; owner_id: string };

type AppContextValue = {
  session: Session | null;
  loading: boolean;
  workspaces: Workspace[];
  workspaceId: string | null;
  activeWorkspace: Workspace | null;
  subscription: WorkspaceSubscription | null;
  effectivePlan: PlanTier;
  setWorkspaceId: (id: string | null) => void;
  refreshWorkspaces: () => Promise<void>;
  signOut: () => Promise<void>;
  sidebarOpen: boolean;
  openSidebar: () => void;
  closeSidebar: () => void;
  avatarUrl: string | null;
};

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: PropsWithChildren) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [workspaceId, setWorkspaceId] = useState<string | null>(null);
  const [subscription, setSubscription] =
    useState<WorkspaceSubscription | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);

  const refreshWorkspaces = useCallback(async () => {
    if (!session) return;
    const { data } = await supabase
      .from("workspaces")
      .select("id,name,owner_id")
      .order("created_at", { ascending: true });
    setWorkspaces((data ?? []) as Workspace[]);
  }, [session]);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setLoading(false);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setLoading(false);
      if (!nextSession) {
        setWorkspaceId(null);
        setSubscription(null);
      }
    });
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    queueMicrotask(() => {
      void refreshWorkspaces();
    });
  }, [refreshWorkspaces, session?.user.id]);

  useEffect(() => {
    let active = true;
    if (!session || !workspaceId) {
      queueMicrotask(() => {
        if (active) setSubscription(null);
      });
      return () => {
        active = false;
      };
    }

    void supabase
      .from("workspace_subscriptions")
      .select(
        "workspace_id,plan,status,member_limit,department_limit,storage_limit_mb,current_period_end",
      )
      .eq("workspace_id", workspaceId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          setSubscription(null);
          return;
        }
        setSubscription((data as WorkspaceSubscription | null) ?? null);
      });

    return () => {
      active = false;
    };
  }, [session, workspaceId]);

  useEffect(() => {
    const avatarPath =
      typeof session?.user.user_metadata.avatar_path === "string"
        ? session.user.user_metadata.avatar_path
        : null;
    if (!session || !avatarPath) {
      queueMicrotask(() => setAvatarUrl(null));
      return;
    }
    void supabase.storage
      .from("avatars")
      .createSignedUrl(avatarPath, 60 * 60 * 24)
      .then(({ data }) => {
        setAvatarUrl(data?.signedUrl ?? null);
      });
  }, [session, session?.user.id, session?.user.user_metadata.avatar_path]);

  const signOut = async () => {
    await removePushToken();
    await supabase.auth.signOut();
  };

  const effectivePlan: PlanTier = workspaceId
    ? getEffectivePlan(subscription)
    : "free";

  return (
    <AppContext.Provider
      value={{
        session,
        loading,
        workspaces,
        workspaceId,
        activeWorkspace:
          workspaces.find((item) => item.id === workspaceId) ?? null,
        subscription,
        effectivePlan,
        setWorkspaceId,
        refreshWorkspaces,
        signOut,
        sidebarOpen,
        openSidebar: () => setSidebarOpen(true),
        closeSidebar: () => setSidebarOpen(false),
        avatarUrl,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const value = useContext(AppContext);
  if (!value) throw new Error("useApp must be used inside AppProvider");
  return value;
}
