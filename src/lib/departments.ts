import { supabase } from "./supabase";

export interface WorkspaceDepartment {
  id: string;
  workspace_id: string;
  name: string;
}

export async function fetchWorkspaceDepartments(
  workspaceId: string,
): Promise<{ data: WorkspaceDepartment[]; error: string | null }> {
  const { data, error } = await supabase
    .from("workspace_departments")
    .select("id,workspace_id,name")
    .eq("workspace_id", workspaceId)
    .order("name", { ascending: true });

  if (error) {
    return { data: [], error: error.message };
  }

  return { data: (data ?? []) as WorkspaceDepartment[], error: null };
}
