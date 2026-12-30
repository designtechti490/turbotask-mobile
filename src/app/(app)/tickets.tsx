import { useEffect, useState } from "react";
import {
  Alert,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import {
  CheckCircle2,
  Hammer,
  Inbox,
  Ticket as TicketIcon,
  Trash2,
} from "lucide-react-native";
import { supabase } from "../../lib/supabase";
import { useApp } from "../../lib/app-context";
import { PLAN_LIMITS, canUseFeature } from "../../lib/plans";

type Ticket = {
  id: string;
  user_id: string;
  title: string;
  sector: string;
  description: string;
  priority: string;
  status: "aberto" | "em_atendimento" | "concluido";
  created_at: string;
};

type Department = {
  id: string;
  name: string;
};

const priorities = [
  ["baixa", "Baixa"],
  ["media", "Média"],
  ["alta", "Alta"],
] as const;

const priorityLabel = (value: string) =>
  priorities.find(([key]) => key === value)?.[1] ?? value;
const statusLabel = (value: Ticket["status"]) =>
  value === "em_atendimento"
    ? "Em atendimento"
    : value === "concluido"
      ? "Concluído"
      : "Aberto";
const ticketCode = (id: string) => id.slice(0, 8).toUpperCase();

export default function TicketsScreen() {
  const { session, workspaceId, activeWorkspace, effectivePlan } = useApp();
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [sector, setSector] = useState("");
  const [priority, setPriority] = useState("baixa");
  const [canManage, setCanManage] = useState(false);
  const isIT = session?.user.app_metadata.role === "it";
  const ticketsAllowed =
    !!workspaceId && canUseFeature(effectivePlan, "tickets");

  useEffect(() => {
    if (!ticketsAllowed) {
      queueMicrotask(() => {
        setTickets([]);
        setDepartments([]);
        setSector("");
        setCanManage(false);
      });
      return;
    }

    queueMicrotask(() => {
      void (async () => {
        if (!session) return;
        let managed = false;
        if (workspaceId) {
          if (activeWorkspace?.owner_id === session.user.id) {
            managed = true;
          } else {
            const { data } = await supabase
              .from("workspace_members")
              .select("role,status,user_id,email")
              .eq("workspace_id", workspaceId);
            const email = session.user.email?.toLowerCase();
            const membership = (data ?? []).find(
              (member) =>
                member.status === "active" &&
                (member.user_id === session.user.id ||
                  member.email.toLowerCase() === email),
            );
            managed =
              membership?.role === "owner" || membership?.role === "admin";
          }

          const { data: deptData, error: deptError } = await supabase
            .from("workspace_departments")
            .select("id,name")
            .eq("workspace_id", workspaceId)
            .order("name", { ascending: true });
          if (deptError) {
            Alert.alert("Erro ao buscar setores", deptError.message);
            setDepartments([]);
            setSector("");
          } else {
            const list = (deptData ?? []) as Department[];
            setDepartments(list);
            setSector((current) =>
              list.some((d) => d.name === current)
                ? current
                : (list[0]?.name ?? ""),
            );
          }
        } else {
          setDepartments([]);
          setSector("");
        }
        setCanManage(managed);

        let query = supabase.from("tickets").select("*");
        query = workspaceId
          ? query.eq("workspace_id", workspaceId)
          : query.is("workspace_id", null);
        if (!isIT && !(workspaceId && managed))
          query = query.eq("user_id", session.user.id);
        const { data, error } = await query.order("created_at", {
          ascending: false,
        });
        if (error) Alert.alert("Erro ao buscar chamados", error.message);
        else setTickets((data ?? []) as Ticket[]);
      })();
    });
  }, [session, workspaceId, activeWorkspace?.owner_id, isIT, ticketsAllowed]);

  const create = async () => {
    if (!title.trim() || !description.trim() || !session || !ticketsAllowed)
      return;
    if (workspaceId && !sector) {
      Alert.alert(
        "Setor obrigatório",
        "Selecione um setor cadastrado para abrir o chamado.",
      );
      return;
    }
    const { data, error } = await supabase
      .from("tickets")
      .insert({
        user_id: session.user.id,
        title: title.trim(),
        description: description.trim(),
        sector: sector || "geral",
        priority,
        status: "aberto",
        workspace_id: workspaceId,
      })
      .select()
      .single();
    if (error) Alert.alert("Erro ao criar chamado", error.message);
    else {
      setTickets((current) => [data as Ticket, ...current]);
      setTitle("");
      setDescription("");
    }
  };

  const updateStatus = async (ticket: Ticket, status: Ticket["status"]) => {
    if (!isIT && !canManage) return;
    const { error } = await supabase
      .from("tickets")
      .update({ status })
      .eq("id", ticket.id);
    if (error) Alert.alert("Erro ao atualizar chamado", error.message);
    else
      setTickets((current) =>
        current.map((item) =>
          item.id === ticket.id ? { ...item, status } : item,
        ),
      );
  };

  const remove = async (ticket: Ticket) => {
    const { error } = await supabase
      .from("tickets")
      .delete()
      .eq("id", ticket.id);
    if (error) Alert.alert("Erro ao excluir chamado", error.message);
    else
      setTickets((current) => current.filter((item) => item.id !== ticket.id));
  };

  const confirmRemove = (ticket: Ticket) => {
    Alert.alert(
      "Excluir chamado?",
      "Essa ação não pode ser desfeita. Tem certeza que deseja excluir este chamado?",
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Excluir",
          style: "destructive",
          onPress: () => void remove(ticket),
        },
      ],
    );
  };

  if (!ticketsAllowed) {
    return (
      <LinearGradient
        colors={["#2563eb", "#7c3aed"]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.page}
      >
        <SafeAreaView style={styles.safe}>
          <View style={styles.upgradeContainer}>
            <View style={styles.upgradeCard}>
              <Text style={styles.upgradeTitle}>
                Chamados disponíveis nos planos Pro e Business
              </Text>
              <Text style={styles.upgradeText}>
                {workspaceId
                  ? `O workspace atual está no plano ${PLAN_LIMITS[effectivePlan].label}. Faça upgrade para abrir e gerenciar chamados por setor.`
                  : "No workspace pessoal (Free) você tem tarefas ilimitadas e Pomodoro. Para chamados, selecione um workspace empresarial Pro ou Business."}
              </Text>
            </View>
          </View>
        </SafeAreaView>
      </LinearGradient>
    );
  }

  return (
    <LinearGradient
      colors={["#2563eb", "#7c3aed"]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={styles.page}
    >
      <SafeAreaView style={styles.safe}>
        <FlatList
          data={tickets}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          ListHeaderComponent={
            <View style={styles.form}>
              <Text style={styles.title}>Abrir Novo Chamado</Text>
              <TextInput
                value={title}
                onChangeText={setTitle}
                placeholder="Título do problema..."
                placeholderTextColor="#93c5fd"
                style={styles.input}
              />
              <TextInput
                value={description}
                onChangeText={setDescription}
                placeholder="Descreva o problema"
                placeholderTextColor="#94a3b8"
                multiline
                style={[styles.input, styles.textarea]}
              />
              <Text style={styles.fieldLabel}>Setor do incidente</Text>
              <View style={styles.selectRow}>
                {departments.length === 0 ? (
                  <Text style={styles.noDeptText}>
                    {workspaceId
                      ? "Nenhum setor cadastrado pelo dono deste workspace."
                      : "Workspace pessoal sem setores empresariais."}
                  </Text>
                ) : (
                  departments.map((dept) => (
                    <Pressable
                      key={dept.id}
                      onPress={() => setSector(dept.name)}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: sector === dept.name }}
                      style={[
                        styles.chip,
                        sector === dept.name && styles.chipActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          sector === dept.name && styles.chipTextActive,
                        ]}
                      >
                        {dept.name}
                      </Text>
                    </Pressable>
                  ))
                )}
              </View>
              <Text style={styles.fieldLabel}>Qual a prioridade?</Text>
              <View style={styles.priorityRow}>
                {priorities.map(([value, label]) => (
                  <Pressable
                    key={value}
                    onPress={() => setPriority(value)}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: priority === value }}
                    style={styles.radioOption}
                  >
                    <View
                      style={[
                        styles.radioOuter,
                        priority === value && styles.radioOuterActive,
                      ]}
                    >
                      {priority === value && <View style={styles.radioInner} />}
                    </View>
                    <Text
                      style={[
                        styles.radioText,
                        priority === value && styles.radioTextActive,
                      ]}
                    >
                      {label}
                    </Text>
                  </Pressable>
                ))}
              </View>
              <View style={styles.formFooter}>
                <Pressable onPress={() => void create()} style={styles.primary}>
                  <Text style={styles.primaryText}>Gerar chamado</Text>
                  <TicketIcon size={17} color="#172554" />
                </Pressable>
                <Text style={styles.ticketCount}>
                  Chamados criados: {tickets.length}
                </Text>
              </View>
            </View>
          }
          renderItem={({ item }) => (
            <View style={styles.ticket}>
              <View style={styles.ticketTop}>
                <View style={styles.ticketTitleRow}>
                  <TicketIcon size={17} color="#fff" />
                  <Text style={styles.ticketTitle}>{item.title}</Text>
                </View>
              </View>
              <Text style={styles.ticketCode}>
                Código: {ticketCode(item.id)}
              </Text>
              <Text style={styles.ticketDescription}>{item.description}</Text>
              <View style={styles.badges}>
                <View style={styles.sectorBadge}>
                  <Text style={styles.sectorBadgeText}>
                    Setor: {item.sector}
                  </Text>
                </View>
                <View
                  style={[
                    styles.priorityBadge,
                    item.priority === "alta" && styles.priorityHigh,
                    item.priority === "media" && styles.priorityMedium,
                    item.priority === "baixa" && styles.priorityLow,
                  ]}
                >
                  <Text
                    style={[
                      styles.priorityBadgeText,
                      item.priority !== "alta" && styles.priorityBadgeDarkText,
                    ]}
                  >
                    Prioridade: {priorityLabel(item.priority)}
                  </Text>
                </View>
                <View
                  style={[
                    styles.statusBadge,
                    item.status === "em_atendimento" && styles.statusInProgress,
                    item.status === "concluido" && styles.statusDone,
                  ]}
                >
                  <Text style={styles.statusBadgeText}>
                    Status: {statusLabel(item.status)}
                  </Text>
                </View>
              </View>
              {(isIT || canManage) && (
                <View style={styles.ticketActions}>
                  <Pressable
                    onPress={() => void updateStatus(item, "em_atendimento")}
                    style={styles.inProgressButton}
                  >
                    <Hammer size={15} color="#dbeafe" />
                    <Text style={styles.inProgressText}>Em atendimento</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => void updateStatus(item, "concluido")}
                    style={styles.completeButton}
                  >
                    <CheckCircle2 size={15} color="#86efac" />
                    <Text style={styles.completeText}>Concluir</Text>
                  </Pressable>
                  {(isIT ||
                    canManage ||
                    (item.status === "aberto" &&
                      item.user_id === session?.user.id)) && (
                    <Pressable
                      onPress={() => confirmRemove(item)}
                      style={styles.deleteButton}
                    >
                      <Trash2 size={15} color="#fca5a5" />
                      <Text style={styles.deleteText}>Excluir</Text>
                    </Pressable>
                  )}
                </View>
              )}
              {!(isIT || canManage) &&
                item.status === "aberto" &&
                item.user_id === session?.user.id && (
                  <View style={styles.ticketActions}>
                    <Pressable
                      onPress={() => confirmRemove(item)}
                      style={styles.deleteButton}
                    >
                      <Trash2 size={15} color="#fca5a5" />
                      <Text style={styles.deleteText}>Excluir</Text>
                    </Pressable>
                  </View>
                )}
            </View>
          )}
          ListEmptyComponent={
            <View style={styles.empty}>
              <View style={styles.emptyIcon}>
                <Inbox size={32} color="#bfdbfe" />
              </View>
              <Text style={styles.emptyText}>Nenhum chamado aberto</Text>
              <Text style={styles.emptyHint}>
                Crie o primeiro chamado usando o formulário acima.
              </Text>
            </View>
          }
        />
      </SafeAreaView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#2563eb" },
  safe: { flex: 1 },
  list: { padding: 16, paddingBottom: 30 },
  upgradeContainer: {
    flex: 1,
    padding: 16,
    justifyContent: "center",
  },
  upgradeCard: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#ffffff25",
    backgroundColor: "#172554cc",
    padding: 24,
    alignItems: "center",
    gap: 10,
  },
  upgradeTitle: {
    color: "#fff",
    fontSize: 19,
    fontWeight: "900",
    textAlign: "center",
  },
  upgradeText: {
    color: "#dbeafe",
    fontSize: 13,
    lineHeight: 20,
    textAlign: "center",
  },
  form: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#ffffff1f",
    backgroundColor: "#172554b3",
    padding: 16,
    marginBottom: 16,
    gap: 8,
  },
  title: { color: "#fff", fontSize: 18, fontWeight: "900", marginBottom: 4 },
  input: {
    minHeight: 46,
    borderRadius: 9,
    backgroundColor: "#17255455",
    borderWidth: 1,
    borderColor: "#2563eb",
    color: "#fff",
    paddingHorizontal: 12,
  },
  textarea: { minHeight: 88, textAlignVertical: "top", paddingTop: 12 },
  fieldLabel: { color: "#fff", fontSize: 12, fontWeight: "800", marginTop: 4 },
  selectRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  noDeptText: { color: "#bfdbfe", fontSize: 12 },
  chip: {
    borderRadius: 999,
    backgroundColor: "#ffffff12",
    paddingHorizontal: 10,
    height: 32,
    justifyContent: "center",
  },
  chipActive: { backgroundColor: "#fff" },
  chipText: { color: "#ffffffb3", fontSize: 11, textTransform: "capitalize" },
  chipTextActive: { color: "#172554", fontWeight: "900" },
  priorityRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 18,
    minHeight: 32,
    alignItems: "center",
  },
  radioOption: { flexDirection: "row", alignItems: "center", gap: 7 },
  radioOuter: {
    width: 17,
    height: 17,
    borderRadius: 9,
    borderWidth: 2,
    borderColor: "#ffffff99",
    alignItems: "center",
    justifyContent: "center",
  },
  radioOuterActive: { borderColor: "#fff", backgroundColor: "#fff" },
  radioInner: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: "#172554",
  },
  radioText: { color: "#ffffffb3", fontSize: 12, fontWeight: "700" },
  radioTextActive: { color: "#fff" },
  formFooter: { gap: 8, marginTop: 4 },
  primary: {
    height: 46,
    borderRadius: 9,
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 4,
    flexDirection: "row",
    gap: 8,
  },
  primaryText: { color: "#172554", fontWeight: "900" },
  ticketCount: { color: "#bfdbfe", fontSize: 12, textAlign: "left" },
  ticket: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#ffffff1f",
    backgroundColor: "#172554b3",
    padding: 14,
    marginBottom: 10,
  },
  ticketTop: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  ticketTitleRow: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  ticketTitle: { flex: 1, color: "#fff", fontSize: 16, fontWeight: "800" },
  ticketCode: { color: "#93c5fd", fontSize: 11, marginTop: 4 },
  ticketDescription: { color: "#ffffffa6", marginTop: 8, lineHeight: 20 },
  badges: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 6,
    marginTop: 12,
  },
  sectorBadge: {
    borderRadius: 999,
    backgroundColor: "#1e3a8a",
    paddingHorizontal: 9,
    height: 26,
    justifyContent: "center",
  },
  sectorBadgeText: { color: "#bfdbfe", fontSize: 11 },
  priorityBadge: {
    borderRadius: 999,
    paddingHorizontal: 9,
    height: 26,
    justifyContent: "center",
  },
  priorityBadgeText: { color: "#fff", fontSize: 11, fontWeight: "800" },
  priorityBadgeDarkText: { color: "#111827" },
  priorityHigh: { backgroundColor: "#ef4444" },
  priorityMedium: { backgroundColor: "#facc15" },
  priorityLow: { backgroundColor: "#10b981" },
  statusBadge: {
    borderRadius: 999,
    backgroundColor: "#ffffff12",
    paddingHorizontal: 9,
    height: 26,
    justifyContent: "center",
  },
  statusInProgress: { backgroundColor: "#1d4ed8" },
  statusDone: { backgroundColor: "#166534" },
  statusBadgeText: { color: "#fff", fontSize: 11, fontWeight: "700" },
  ticketActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 12,
  },
  inProgressButton: {
    minHeight: 36,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#93c5fd55",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 10,
  },
  inProgressText: { color: "#dbeafe", fontSize: 11, fontWeight: "800" },
  completeButton: {
    minHeight: 36,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#4ade8066",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 10,
  },
  completeText: { color: "#86efac", fontSize: 11, fontWeight: "800" },
  deleteButton: {
    minHeight: 36,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#f8717166",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 10,
  },
  deleteText: { color: "#fca5a5", fontSize: 11, fontWeight: "800" },
  empty: { alignItems: "center", marginTop: 20, paddingHorizontal: 24 },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: "#ffffff18",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  emptyText: {
    color: "#fff",
    fontSize: 17,
    fontWeight: "900",
    textAlign: "center",
  },
  emptyHint: {
    color: "#ffffff99",
    fontSize: 13,
    marginTop: 4,
    textAlign: "center",
  },
});
