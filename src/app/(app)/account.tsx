import { useState } from "react";
import {
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import * as ImagePicker from "expo-image-picker";
import { LinearGradient } from "expo-linear-gradient";
import { supabase } from "../../lib/supabase";
import { useApp } from "../../lib/app-context";
import { PLAN_LIMITS } from "../../lib/plans";
import { CreditCard, Menu } from "lucide-react-native";
import {
  blobToUint8Array,
  createAttachmentId,
  getImageMimeType,
} from "../../lib/attachment";

export default function AccountScreen() {
  const {
    session,
    signOut,
    openSidebar,
    avatarUrl,
    activeWorkspace,
    effectivePlan,
  } = useApp();
  const [username, setUsername] = useState(
    typeof session?.user.user_metadata.username === "string"
      ? session.user.user_metadata.username
      : "",
  );
  const [email, setEmail] = useState(session?.user.email ?? "");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const saveProfile = async () => {
    if (!username.trim())
      return Alert.alert("Nome inválido", "Informe um nome de usuário.");
    const { error } = await supabase.auth.updateUser({
      data: { ...session?.user.user_metadata, username: username.trim() },
    });
    if (error) Alert.alert("Não foi possível salvar o perfil", error.message);
    else Alert.alert("Perfil atualizado", "Seu nome de usuário foi salvo.");
  };

  const saveEmail = async () => {
    const nextEmail = email.trim();
    if (
      !nextEmail ||
      nextEmail.toLowerCase() === session?.user.email?.toLowerCase()
    )
      return;
    const { error } = await supabase.auth.updateUser({ email: nextEmail });
    if (error)
      Alert.alert("Não foi possível atualizar o e-mail", error.message);
    else
      Alert.alert(
        "Confirme seu novo e-mail",
        "Enviamos uma mensagem para confirmar a alteração.",
      );
  };

  const savePassword = async () => {
    if (password.length < 6)
      return Alert.alert(
        "Senha muito curta",
        "A senha deve ter pelo menos 6 caracteres.",
      );
    if (password !== confirmation)
      return Alert.alert(
        "As senhas não conferem",
        "Confirme a nova senha corretamente.",
      );
    const { error } = await supabase.auth.updateUser({ password });
    if (error) Alert.alert("Não foi possível atualizar a senha", error.message);
    else {
      setPassword("");
      setConfirmation("");
      Alert.alert("Senha atualizada");
    }
  };

  const changeAvatar = async () => {
    if (!session) return;
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted)
      return Alert.alert(
        "Permissão necessária",
        "Autorize o acesso às fotos para alterar sua imagem.",
      );
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
    });
    if (result.canceled) return;
    const asset = result.assets[0];
    const extension =
      asset.mimeType === "image/png"
        ? "png"
        : asset.mimeType === "image/webp"
          ? "webp"
          : "jpg";
    const path = `${session.user.id}/${createAttachmentId()}.${extension}`;
    const response = await fetch(asset.uri);
    const uploadBlob = await response.blob();
    const bytes = await blobToUint8Array(uploadBlob);
    const { error: uploadError } = await supabase.storage
      .from("avatars")
      .upload(path, bytes, {
        cacheControl: "3600",
        contentType: getImageMimeType(
          asset.fileName ?? `avatar.${extension}`,
          asset.mimeType,
        ),
        upsert: false,
      });
    if (uploadError)
      return Alert.alert("Não foi possível enviar a foto", uploadError.message);
    const { error } = await supabase.auth.updateUser({
      data: { ...session.user.user_metadata, avatar_path: path },
    });
    if (error)
      Alert.alert("Não foi possível salvar a foto no perfil", error.message);
    else Alert.alert("Foto de perfil atualizada");
  };

  const signOutAndRedirect = async () => {
    await signOut();
  };

  return (
    <LinearGradient
      colors={["#2563eb", "#7c3aed"]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={styles.page}
    >
      <SafeAreaView style={styles.safe}>
        <ScrollView contentContainerStyle={styles.content}>
          <Pressable onPress={openSidebar} style={styles.menuButton}>
            <Menu size={20} color="#fff" />
          </Pressable>
          <Text style={styles.title}>Perfil e configurações</Text>
          <Text style={styles.subtitle}>
            Gerencie seus dados, acesso e preferências da conta.
          </Text>

          <View style={styles.card}>
            <View style={styles.avatarRow}>
              <View style={styles.avatar}>
                {avatarUrl ? (
                  <Image
                    source={{ uri: avatarUrl }}
                    style={styles.avatarImage}
                  />
                ) : (
                  <Text style={styles.avatarText}>
                    {(username || session?.user.email || "U")
                      .slice(0, 1)
                      .toUpperCase()}
                  </Text>
                )}
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.cardTitle}>Foto de perfil</Text>
                <Text style={styles.cardDescription}>
                  PNG, JPG ou WebP. Tamanho máximo de 5 MB.
                </Text>
                <Pressable onPress={changeAvatar} style={styles.smallButton}>
                  <Text style={styles.smallButtonText}>Alterar foto</Text>
                </Pressable>
              </View>
            </View>
            <View style={styles.divider} />
            <Text style={styles.label}>Nome de usuário</Text>
            <TextInput
              value={username}
              onChangeText={setUsername}
              placeholder="Como devemos chamar você?"
              placeholderTextColor="#94a3b8"
              style={styles.input}
            />
            <Pressable onPress={saveProfile} style={styles.primary}>
              <Text style={styles.primaryText}>Salvar perfil</Text>
            </Pressable>
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>E-mail da conta</Text>
            <Text style={styles.cardDescription}>
              Será necessário confirmar a alteração pelo e-mail recebido.
            </Text>
            <TextInput
              value={email}
              onChangeText={setEmail}
              placeholder="Novo e-mail"
              placeholderTextColor="#94a3b8"
              keyboardType="email-address"
              autoCapitalize="none"
              style={styles.input}
            />
            <Pressable onPress={saveEmail} style={styles.primary}>
              <Text style={styles.primaryText}>Atualizar e-mail</Text>
            </Pressable>
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>Senha</Text>
            <Text style={styles.cardDescription}>
              Escolha uma senha com pelo menos 6 caracteres.
            </Text>
            <View style={styles.passwordRow}>
              <TextInput
                value={password}
                onChangeText={setPassword}
                placeholder="Nova senha"
                placeholderTextColor="#94a3b8"
                secureTextEntry={!showPassword}
                style={[styles.input, styles.passwordInput]}
              />
              <Pressable
                onPress={() => setShowPassword((value) => !value)}
                style={styles.eye}
              >
                <Text style={styles.eyeText}>
                  {showPassword ? "Ocultar" : "Mostrar"}
                </Text>
              </Pressable>
            </View>
            <TextInput
              value={confirmation}
              onChangeText={setConfirmation}
              placeholder="Confirmar nova senha"
              placeholderTextColor="#94a3b8"
              secureTextEntry={!showPassword}
              style={styles.input}
            />
            <Pressable onPress={savePassword} style={styles.primary}>
              <Text style={styles.primaryText}>Atualizar senha</Text>
            </Pressable>
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>Integrações / MCP</Text>
            <Text style={styles.cardDescription}>
              Nenhuma integração MCP configurada nesta conta.
            </Text>
            <Text style={styles.badge}>Em breve</Text>
          </View>

          <View style={styles.card}>
            <View style={styles.cardHeader}>
              <CreditCard size={18} color="#bfdbfe" />
              <Text style={styles.cardTitle}>Informações de pagamento</Text>
            </View>
            <Text style={styles.cardDescription}>
              {activeWorkspace
                ? `Gerencie o plano e a cobrança de ${activeWorkspace.name}.`
                : "Gerencie seu plano, método de pagamento e faturas da conta."}
            </Text>
            <View style={styles.paymentRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.label}>Plano atual</Text>
                <Text style={styles.paymentValue}>
                  {PLAN_LIMITS[effectivePlan].label}
                </Text>
              </View>
              <Text style={styles.badge}>Em breve</Text>
            </View>
            <Pressable
              onPress={() =>
                Alert.alert(
                  "Pagamento em breve",
                  "O gerenciamento de assinatura e métodos de pagamento estará disponível em breve.",
                )
              }
              style={styles.smallButton}
            >
              <Text style={styles.smallButtonText}>Gerenciar pagamento</Text>
            </Pressable>
          </View>

          <Pressable onPress={signOutAndRedirect} style={styles.signOut}>
            <Text style={styles.signOutText}>Sair da conta</Text>
          </Pressable>
        </ScrollView>
      </SafeAreaView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#2563eb" },
  safe: { flex: 1 },
  content: { padding: 16, gap: 12, paddingBottom: 36 },
  menuButton: {
    width: 44,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#ffffff1f",
    backgroundColor: "#17255499",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 2,
  },
  menuText: { color: "#fff", fontSize: 18 },
  title: { color: "#fff", fontSize: 24, fontWeight: "900" },
  subtitle: { color: "#ffffffa6", marginBottom: 4 },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#ffffff1f",
    backgroundColor: "#172554b3",
    padding: 16,
    gap: 8,
  },
  cardHeader: { flexDirection: "row", alignItems: "center", gap: 8 },
  avatarRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  avatar: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: "#ffffff18",
    borderWidth: 1,
    borderColor: "#ffffff25",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarImage: { width: 76, height: 76, borderRadius: 38 },
  avatarText: { color: "#fff", fontSize: 26, fontWeight: "900" },
  cardTitle: { color: "#fff", fontSize: 17, fontWeight: "800" },
  cardDescription: {
    color: "#ffffff99",
    fontSize: 12,
    lineHeight: 18,
    marginVertical: 4,
  },
  paymentRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    marginVertical: 4,
  },
  paymentValue: { color: "#bfdbfe", fontSize: 13, fontWeight: "700" },
  smallButton: {
    alignSelf: "flex-start",
    height: 34,
    borderRadius: 8,
    backgroundColor: "#ffffff18",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 10,
  },
  smallButtonText: { color: "#fff", fontSize: 12, fontWeight: "700" },
  divider: { height: 1, backgroundColor: "#ffffff14", marginVertical: 8 },
  label: { color: "#fff", fontSize: 13, fontWeight: "700" },
  input: {
    height: 46,
    borderRadius: 9,
    backgroundColor: "#ffffff0d",
    borderWidth: 1,
    borderColor: "#ffffff1f",
    color: "#fff",
    paddingHorizontal: 12,
  },
  passwordRow: { position: "relative" },
  passwordInput: { paddingRight: 75 },
  eye: {
    position: "absolute",
    right: 8,
    top: 8,
    height: 30,
    justifyContent: "center",
  },
  eyeText: { color: "#bfdbfe", fontSize: 11, fontWeight: "700" },
  primary: {
    height: 46,
    borderRadius: 9,
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 4,
  },
  primaryText: { color: "#172554", fontWeight: "900" },
  badge: {
    alignSelf: "flex-start",
    color: "#ffffffaa",
    backgroundColor: "#ffffff12",
    borderRadius: 999,
    overflow: "hidden",
    paddingHorizontal: 10,
    paddingVertical: 5,
    fontSize: 11,
  },
  signOut: {
    height: 46,
    borderRadius: 9,
    backgroundColor: "#7f1d1d",
    alignItems: "center",
    justifyContent: "center",
  },
  signOutText: { color: "#fff", fontWeight: "900" },
});
