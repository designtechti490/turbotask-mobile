import { useCallback, useEffect, useState } from "react";
import {
  Alert,
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Bell, X } from "lucide-react-native";
import { supabase } from "../lib/supabase";
import { registerPush } from "../lib/push";

type Item = {
  id: string;
  title: string;
  body: string | null;
  read_at: string | null;
  created_at: string;
};

export function NotificationButton({ userId }: { userId: string }) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Item[]>([]);
  const [pushOn, setPushOn] = useState(false);
  const unread = items.some((item) => !item.read_at);

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from("notifications")
      .select("id,title,body,read_at,created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(30);
    if (error) console.warn("Notificações:", error.message);
    else setItems(data as Item[]);
  }, [userId]);

  useEffect(() => {
    void Promise.resolve().then(load);
    registerPush()
      .then(() => setPushOn(true))
      .catch((error) => console.warn("Push:", error.message));
    const channel = supabase
      .channel(`notifications-${userId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "notifications",
          filter: `user_id=eq.${userId}`,
        },
        () => void load(),
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [userId, load]);

  const markAllRead = async () => {
    const { error } = await supabase
      .from("notifications")
      .update({ read_at: new Date().toISOString() })
      .eq("user_id", userId)
      .is("read_at", null);
    if (error) Alert.alert("Erro", error.message);
    else await load();
  };

  return (
    <>
      <Pressable
        onPress={() => {
          setOpen(true);
          void load();
        }}
        style={styles.button}
        accessibilityLabel="Notificações"
      >
        <Bell size={20} color="#fff" />
        {unread && <View style={styles.dot} />}
      </Pressable>
      <Modal
        visible={open}
        transparent
        animationType="fade"
        onRequestClose={() => setOpen(false)}
      >
        <View style={styles.backdrop}>
          <View style={styles.panel}>
            <View style={styles.row}>
              <Text style={styles.heading}>Notificações</Text>
              <Pressable onPress={() => setOpen(false)} hitSlop={12}>
                <X size={20} color="#fff" />
              </Pressable>
            </View>
            <FlatList
              data={items}
              keyExtractor={(item) => item.id}
              ListEmptyComponent={
                <Text style={styles.muted}>Nenhuma notificação.</Text>
              }
              renderItem={({ item }) => (
                <View style={[styles.item, item.read_at && { opacity: 0.5 }]}>
                  <Text style={styles.title}>{item.title}</Text>
                  {item.body && <Text style={styles.muted}>{item.body}</Text>}
                  <Text style={styles.muted}>
                    {new Date(item.created_at).toLocaleString("pt-BR")}
                  </Text>
                </View>
              )}
            />
            {unread && (
              <Pressable onPress={markAllRead} style={styles.action}>
                <Text style={styles.title}>Marcar como lidas</Text>
              </Pressable>
            )}
            {!pushOn && (
              <Pressable
                onPress={() =>
                  registerPush()
                    .then(() => {
                      setPushOn(true);
                      Alert.alert("Push ativado");
                    })
                    .catch((error) => Alert.alert("Push", error.message))
                }
                style={styles.action}
              >
                <Text style={styles.title}>Ativar push</Text>
              </Pressable>
            )}
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  button: {
    width: 44,
    height: 44,
    borderRadius: 10,
    backgroundColor: "#17255499",
    alignItems: "center",
    justifyContent: "center",
  },
  dot: {
    position: "absolute",
    top: 10,
    right: 10,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: "#ef4444",
  },
  backdrop: {
    flex: 1,
    backgroundColor: "#020617bb",
    justifyContent: "center",
    padding: 16,
  },
  panel: {
    maxHeight: "80%",
    borderRadius: 16,
    backgroundColor: "#172554",
    padding: 16,
    gap: 8,
  },
  row: { flexDirection: "row", justifyContent: "space-between" },
  heading: { color: "#fff", fontSize: 18, fontWeight: "800" },
  item: {
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: "#ffffff1f",
  },
  title: { color: "#fff", fontWeight: "700" },
  muted: { color: "#ffffff99", fontSize: 12 },
  action: {
    height: 42,
    borderRadius: 9,
    backgroundColor: "#ffffff18",
    alignItems: "center",
    justifyContent: "center",
  },
});
