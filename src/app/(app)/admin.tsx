import { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Building2, Plus, Trash2, Users } from "lucide-react-native";
import { supabase } from "../../lib/supabase";
import { useApp } from "../../lib/app-context";
import { PLAN_LIMITS, canAddDepartment } from "../../lib/plans";

type Member = {
  workspace_id: string;
  user_id: string | null;
  email: string;
  role: "owner" | "admin" | "member";
  status: "active" | "invited";
};

type Department = {
  id: string;
  workspace_id: string;
  name: string;
};

export default function AdminScreen() {
  const { session, activeWorkspace, workspaceId, subscription, effectivePlan } =
    useApp();
  const [members, setMembers] = useState<Member[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"admin" | "member">("member");
  const [departmentName, setDepartmentName] = useState("");
  const [savingDepartment, setSavingDepartment] = useState(false);

  const currentMember = members.find(
    (member) =>
      member.user_id === session?.user.id ||
      member.email.toLowerCase() === (session?.user.email ?? "").toLowerCase(),
  );
  const isOwner =
    !!activeWorkspace &&
    (activeWorkspace.owner_id === session?.user.id ||
      currentMember?.role === "owner");

  const departmentLimit = workspaceId
    ? (subscription?.department_limit ??
      PLAN_LIMITS[effectivePlan].maxDepartments)
    : 0;
  const canCreateDepartment =
    isOwner &&
    canAddDepartment(effectivePlan, departments.length, departmentLimit);

  const load = useCallback(async () => {
    if (!workspaceId) return null;
    const [membersRes, departmentsRes] = await Promise.all([
      supabase
        .from("workspace_members")
        .select("*")
        .eq("workspace_id", workspaceId)
        .order("created_at"),
      supabase
        .from("workspace_departments")
        .select("id,workspace_id,name")
        .eq("workspace_id", workspaceId)
        .order("name", { ascending: true }),
    ]);

    if (membersRes.error) {
      Alert.alert("Erro ao buscar membros", membersRes.error.message);
    }
    if (departmentsRes.error) {
      Alert.alert("Erro ao buscar setores", departmentsRes.error.message);
    }

    return {
      members: membersRes.error ? null : ((membersRes.data ?? []) as Member[]),
      departments: departmentsRes.error
        ? null
        : ((departmentsRes.data ?? []) as Department[]),
    };
  }, [workspaceId]);

  useEffect(() => {
    let active = true;
    void load().then((loaded) => {
      if (!active || !loaded) return;
      if (loaded.members) setMembers(loaded.members);
      if (loaded.departments) setDepartments(loaded.departments);
    });
    return () => {
      active = false;
    };
  }, [load]);

  const invite = async () => {
    if (!workspaceId || !email.trim()) return;
    const normalized = email.trim().toLowerCase();
    const { error } = await supabase.from("workspace_members").insert({
      workspace_id: workspaceId,
      email: normalized,
      role,
      status: "invited",
    });
    if (error) {
      Alert.alert("Erro ao convidar membro", error.message);
    } else {
      setEmail("");
      const loaded = await load();
      if (loaded?.members) setMembers(loaded.members);
    }
  };

  const addDepartment = async () => {
    const name = departmentName.trim();
    if (!workspaceId || !name || !isOwner) return;

    if (!canCreateDepartment) {
      Alert.alert(
        "Limite de setores atingido",
        effectivePlan === "free"
          ? "O plano Free não permite setores. Faça upgrade para o Pro ou Business."
          : `Seu plano permite até ${departmentLimit} setores neste workspace.`,
      );
      return;
    }

    setSavingDepartment(true);
    const { data, error } = await supabase
      .from("workspace_departments")
      .insert({ workspace_id: workspaceId, name })
      .select("id,workspace_id,name")
      .single();
    setSavingDepartment(false);

    if (error) {
      Alert.alert("Erro ao adicionar setor", error.message);
    } else if (data) {
      setDepartments((current) => [...current, data as Department]);
      setDepartmentName("");
    }
  };

  const removeDepartment = async (id: string) => {
    if (!workspaceId || !isOwner) return;
    const { error } = await supabase
      .from("workspace_departments")
      .delete()
      .eq("id", id)
      .eq("workspace_id", workspaceId);
    if (error) {
      Alert.alert("Erro ao remover setor", error.message);
    } else {
      setDepartments((current) => current.filter((dept) => dept.id !== id));
    }
  };

  if (!activeWorkspace)
    return (
      <View style={styles.page}>
        <SafeAreaView style={styles.safe}>
          <Text style={styles.empty}>
            Selecione um workspace para administrar.
          </Text>
        </SafeAreaView>
      </View>
    );

  return (
    <View style={styles.page}>
      <SafeAreaView style={styles.safe}>
        <ScrollView contentContainerStyle={styles.content}>
          <Text style={styles.title}>Painel administrativo</Text>
          <Text style={styles.subtitle}>
            Gerencie membros e permissões de {activeWorkspace.name} (
            {PLAN_LIMITS[effectivePlan].label}).
          </Text>

          <View style={styles.card}>
            <View style={styles.cardHeader}>
              <Users size={18} color="#bfdbfe" />
              <Text style={styles.cardTitle}>Membros</Text>
            </View>
            <Text style={styles.count}>{members.length} membros</Text>
            <TextInput
              value={email}
              onChangeText={setEmail}
              placeholder="email@empresa.com"
              placeholderTextColor="#94a3b8"
              autoCapitalize="none"
              keyboardType="email-address"
              style={styles.input}
            />
            <View style={styles.roleRow}>
              {(["member", "admin"] as const).map((item) => (
                <Pressable
                  key={item}
                  onPress={() => setRole(item)}
                  style={[styles.role, role === item && styles.roleActive]}
                >
                  <Text
                    style={[
                      styles.roleText,
                      role === item && styles.roleTextActive,
                    ]}
                  >
                    {item === "admin" ? "Admin" : "Membro"}
                  </Text>
                </Pressable>
              ))}
            </View>
            <Pressable onPress={() => void invite()} style={styles.primary}>
              <Text style={styles.primaryText}>Convidar</Text>
            </Pressable>
            <View style={styles.members}>
              {members.map((member) => (
                <View
                  key={`${member.workspace_id}-${member.email}`}
                  style={styles.member}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={styles.memberEmail}>{member.email}</Text>
                    <Text style={styles.memberStatus}>
                      {member.status === "invited" ? "Convidado" : "Ativo"}
                    </Text>
                  </View>
                  <Text style={styles.memberRole}>{member.role}</Text>
                </View>
              ))}
            </View>
          </View>

          {isOwner && (
            <View style={[styles.card, { marginTop: 16 }]}>
              <View style={styles.cardHeaderBetween}>
                <View style={styles.cardHeader}>
                  <Building2 size={18} color="#bfdbfe" />
                  <Text style={styles.cardTitle}>Setores</Text>
                </View>
                <Text style={styles.limitBadge}>
                  {departments.length} / {departmentLimit ?? "∞"}
                </Text>
              </View>
              <Text style={styles.count}>
                Setores usados na abertura de chamados ({departments.length})
              </Text>
              <View style={styles.deptRow}>
                <TextInput
                  value={departmentName}
                  onChangeText={setDepartmentName}
                  placeholder="Ex.: Financeiro, RH, Infra"
                  placeholderTextColor="#94a3b8"
                  style={[styles.input, { flex: 1 }]}
                />
                <Pressable
                  onPress={() => void addDepartment()}
                  disabled={
                    savingDepartment ||
                    !departmentName.trim() ||
                    !canCreateDepartment
                  }
                  style={[
                    styles.addDeptButton,
                    (!departmentName.trim() ||
                      savingDepartment ||
                      !canCreateDepartment) &&
                      styles.disabled,
                  ]}
                  accessibilityLabel="Adicionar setor"
                >
                  <Plus size={18} color="#172554" />
                </Pressable>
              </View>
              <View style={styles.members}>
                {departments.map((dept) => (
                  <View key={dept.id} style={styles.member}>
                    <Text style={[styles.memberEmail, { flex: 1 }]}>
                      {dept.name}
                    </Text>
                    <Pressable
                      onPress={() => void removeDepartment(dept.id)}
                      style={styles.removeDeptButton}
                      accessibilityLabel={`Remover ${dept.name}`}
                    >
                      <Trash2 size={16} color="#fca5a5" />
                    </Pressable>
                  </View>
                ))}
              </View>
            </View>
          )}
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const styles = {
  page: { flex: 1, backgroundColor: "#2563eb" },
  safe: { flex: 1 },
  content: { padding: 16, paddingBottom: 32 },
  title: { color: "#fff", fontSize: 24, fontWeight: "900" },
  subtitle: { color: "#ffffffa6", marginTop: 4, marginBottom: 16 },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#ffffff1f",
    backgroundColor: "#172554b3",
    padding: 16,
  },
  cardHeader: { flexDirection: "row", alignItems: "center", gap: 8 },
  cardHeaderBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  limitBadge: {
    color: "#fff",
    backgroundColor: "#ffffff18",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    fontSize: 11,
    fontWeight: "800",
    overflow: "hidden",
  },
  cardTitle: { color: "#fff", fontSize: 18, fontWeight: "800" },
  count: { color: "#ffffff99", fontSize: 12, marginTop: 2, marginBottom: 14 },
  input: {
    height: 46,
    borderRadius: 9,
    backgroundColor: "#ffffff0d",
    borderWidth: 1,
    borderColor: "#ffffff1f",
    color: "#fff",
    paddingHorizontal: 12,
  },
  deptRow: { flexDirection: "row", gap: 8, alignItems: "center" },
  addDeptButton: {
    width: 46,
    height: 46,
    borderRadius: 9,
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
  },
  disabled: { opacity: 0.5 },
  removeDeptButton: { padding: 6 },
  roleRow: { flexDirection: "row", gap: 8, marginTop: 8 },
  role: {
    flex: 1,
    height: 40,
    borderRadius: 8,
    backgroundColor: "#ffffff10",
    alignItems: "center",
    justifyContent: "center",
  },
  roleActive: { backgroundColor: "#fff" },
  roleText: { color: "#ffffffb3", fontWeight: "700" },
  roleTextActive: { color: "#172554" },
  primary: {
    height: 46,
    borderRadius: 9,
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 8,
  },
  primaryText: { color: "#172554", fontWeight: "900" },
  members: { marginTop: 14 },
  member: {
    minHeight: 54,
    borderBottomWidth: 1,
    borderBottomColor: "#ffffff14",
    flexDirection: "row",
    alignItems: "center",
  },
  memberEmail: { color: "#fff", fontWeight: "700" },
  memberStatus: { color: "#ffffff70", fontSize: 11, marginTop: 2 },
  memberRole: {
    color: "#fff",
    backgroundColor: "#ffffff12",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
    fontSize: 10,
    textTransform: "uppercase",
    fontWeight: "900",
  },
  empty: { color: "#fff", textAlign: "center", marginTop: 40 },
} as const;
