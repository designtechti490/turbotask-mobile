import Constants, { ExecutionEnvironment } from "expo-constants";
import { Platform } from "react-native";
import { supabase } from "./supabase";

type NotificationsModule = {
  AndroidImportance: { HIGH: number };
  setNotificationHandler: (handler: {
    handleNotification: () => Promise<{
      shouldShowBanner: boolean;
      shouldShowList: boolean;
      shouldPlaySound: boolean;
      shouldSetBadge: boolean;
    }>;
  }) => void;
  setNotificationChannelAsync: (
    channelId: string,
    channel: { name: string; importance: number },
  ) => Promise<void>;
  requestPermissionsAsync: () => Promise<{ granted: boolean }>;
  getExpoPushTokenAsync: (options: {
    projectId?: string;
  }) => Promise<{ data: string }>;
};

// O Expo Go não recebe push remoto no Android, então o módulo nem é carregado nele.
let Notifications: NotificationsModule | null = null;

async function loadNotifications(): Promise<NotificationsModule | null> {
  if (Constants.executionEnvironment === ExecutionEnvironment.StoreClient) {
    return null;
  }

  try {
  Notifications = (await import("expo-notifications")) as unknown as NotificationsModule;
  } catch {
    Notifications = null;
  }

  Notifications?.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });

  return Notifications;
}

let token: string | null = null;

export async function registerPush() {
  await loadNotifications();
  if (!Notifications)
    throw new Error("Push não funciona no Expo Go. Use o APK.");
  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync("default", {
      name: "Lembretes",
      importance: Notifications.AndroidImportance.HIGH,
    });
  }
  const permission = await Notifications.requestPermissionsAsync();
  if (!permission.granted) throw new Error("Permissão de notificações negada.");
  token = (
    await Notifications.getExpoPushTokenAsync({
      projectId: Constants.expoConfig?.extra?.eas?.projectId,
    })
  ).data;
  const { error } = await supabase.rpc("save_expo_token", { p_token: token });
  if (error) throw error;
}

export async function removePushToken() {
  if (token)
    await supabase.from("expo_push_tokens").delete().eq("token", token);
}
