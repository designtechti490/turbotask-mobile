import { Redirect } from "expo-router";
import { useState } from "react";
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { supabase } from "../lib/supabase";
import { useApp } from "../lib/app-context";
import { Eye, EyeOff } from "lucide-react-native";

export default function AuthScreen() {
  const { session } = useApp();
  const [isSignUp, setIsSignUp] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  if (session) return <Redirect href="/(app)/tasks" />;

  const submit = async () => {
    if (!email.trim() || password.length < 6) {
      Alert.alert(
        "Dados incompletos",
        "Informe um e-mail válido e uma senha com pelo menos 6 caracteres.",
      );
      return;
    }
    setSubmitting(true);
    const action = isSignUp
      ? supabase.auth.signUp({ email: email.trim(), password })
      : supabase.auth.signInWithPassword({ email: email.trim(), password });
    const { data, error } = await action;
    setSubmitting(false);
    if (error) {
      Alert.alert("Não foi possível continuar", error.message);
    } else if (isSignUp && !data.session) {
      Alert.alert(
        "Conta criada",
        "Verifique seu e-mail para confirmar o cadastro.",
      );
    }
  };

  return (
    <LinearGradient
      colors={["#2563eb", "#7c3aed"]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={styles.page}
    >
      <KeyboardAvoidingView
        style={styles.center}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <View style={styles.card}>
          <View style={styles.logoRow}>
            <Text style={styles.logo}>✅ TurboTask</Text>
          </View>
          <Text style={styles.subtitle}>
            {isSignUp ? "Crie sua conta" : "Entre para acessar suas tarefas"}
          </Text>
          <TextInput
            value={email}
            onChangeText={setEmail}
            placeholder="Seu e-mail"
            placeholderTextColor="#94a3b8"
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
            style={styles.input}
          />
          <View style={styles.passwordRow}>
            <TextInput
              value={password}
              onChangeText={setPassword}
              placeholder="Sua senha (mín. 6 caracteres)"
              placeholderTextColor="#94a3b8"
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              autoComplete={isSignUp ? "new-password" : "current-password"}
              style={[styles.input, styles.passwordInput]}
            />
            <Pressable
              style={styles.eye}
              onPress={() => setShowPassword((value) => !value)}
            >
              {showPassword ? (
                <EyeOff size={18} color="#475569" />
              ) : (
                <Eye size={18} color="#475569" />
              )}
            </Pressable>
          </View>
          <Pressable
            style={styles.primary}
            onPress={submit}
            disabled={submitting}
          >
            <Text style={styles.primaryText}>
              {submitting ? "Aguarde..." : isSignUp ? "Cadastrar" : "Entrar"}
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setIsSignUp((value) => !value)}
            style={styles.link}
          >
            <Text style={styles.linkText}>
              {isSignUp
                ? "Já tem conta? Fazer login"
                : "Não tem conta? Cadastre-se"}
            </Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#2563eb" },
  center: { flex: 1, justifyContent: "center", padding: 16 },
  card: {
    width: "100%",
    maxWidth: 390,
    alignSelf: "center",
    gap: 12,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#ffffff1f",
    backgroundColor: "#172554cc",
    padding: 24,
  },
  logoRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  logo: {
    color: "#fff",
    fontSize: 30,
    fontWeight: "900",
    textAlign: "center",
    fontStyle: "italic",
  },
  subtitle: { color: "#ffffffb3", textAlign: "center", marginBottom: 8 },
  input: {
    height: 48,
    borderRadius: 10,
    backgroundColor: "#fff",
    color: "#0f172a",
    paddingHorizontal: 14,
  },
  passwordRow: { position: "relative" },
  passwordInput: { paddingRight: 52 },
  eye: {
    position: "absolute",
    right: 8,
    top: 8,
    width: 32,
    height: 32,
    alignItems: "center",
    justifyContent: "center",
  },
  eyeText: { color: "#475569", fontWeight: "800" },
  primary: {
    height: 48,
    borderRadius: 10,
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
  },
  primaryText: { color: "#0f172a", fontWeight: "900" },
  link: { paddingVertical: 6 },
  linkText: {
    color: "#ffffffb3",
    textAlign: "center",
    textDecorationLine: "underline",
    fontSize: 12,
  },
});
