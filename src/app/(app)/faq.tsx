import { LinearGradient } from "expo-linear-gradient";
import { ScrollView, StyleSheet, Text, View } from "react-native";

const QUESTIONS = [
  {
    question: "Para quem é esse app?",
    answer:
      "Para quem quer organizar suas tarefas e projetos de forma simples e eficiente. Pode ser usado tanto para empresas, como para pessoas comuns que querem organizar suas tarefas pessoais.",
  },
  {
    question: "Como crio um workspace?",
    answer:
      "Abra o menu lateral, toque no workspace atual e em “Criar workspace”.",
  },
  {
    question: "Como funciona o Pomodoro?",
    answer: "Ciclos de 25 minutos de foco com pausas de 5 minutos.",
  },
  {
    question: "O que posso anexar?",
    answer: "Imagens de até 5 MB e documentos de até 10 MB.",
  },
  {
    question: "Como recebo lembretes?",
    answer: "Informe data e hora na tarefa e permita as notificações no app.",
  },
];

export default function FaqScreen() {
  return (
    <LinearGradient
      colors={["#1e3a8a", "#1e40af"]}
      style={styles.gradient}
    >
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.heading}>Perguntas frequentes</Text>
        {QUESTIONS.map(({ question, answer }) => (
          <View key={question} style={styles.card}>
            <Text style={styles.question}>{question}</Text>
            <Text style={styles.answer}>{answer}</Text>
          </View>
        ))}
      </ScrollView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  gradient: {
    flex: 1,
  },
  content: {
    padding: 16,
    gap: 10,
  },
  heading: { color: "#fff", fontSize: 22, fontWeight: "900" },
  card: { borderRadius: 12, backgroundColor: "#172554b3", padding: 14 },
  question: { color: "#fff", fontWeight: "800", marginBottom: 6 },
  answer: { color: "#ffffffb3" },
});
