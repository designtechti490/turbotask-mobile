import { StyleSheet, TextInput } from "react-native";

// "25/12/2026 14:30" (horário local) -> ISO em UTC. Vazio = sem data; undefined = inválido.
export function parseDue(value: string): string | null | undefined {
  if (!value.trim()) return null;
  const match = value.match(/^(\d{2})\/(\d{2})\/(\d{4}) (\d{2}):(\d{2})$/);
  if (!match) return undefined;
  const [, d, m, y, h, min] = match.map(Number);
  const date = new Date(y, m - 1, d, h, min);
  const valid =
    date.getDate() === d && date.getMonth() === m - 1 && h < 24 && min < 60;
  return valid ? date.toISOString() : undefined;
}

export function formatDue(iso?: string | null) {
  if (!iso) return "";
  const date = new Date(iso);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${two(date.getDate())}/${two(date.getMonth() + 1)}/${date.getFullYear()} ${two(date.getHours())}:${two(date.getMinutes())}`;
}

function mask(value: string) {
  const n = value.replace(/\D/g, "").slice(0, 12);
  return [
    n.slice(0, 2),
    "/",
    n.slice(2, 4),
    "/",
    n.slice(4, 8),
    " ",
    n.slice(8, 10),
    ":",
    n.slice(10),
  ]
    .join("")
    .replace(/\D+$/, "");
}

export function DueInput({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <TextInput
      value={value}
      onChangeText={(next) => onChange(mask(next))}
      placeholder="Data e hora: DD/MM/AAAA HH:MM"
      placeholderTextColor="#93c5fd"
      keyboardType="number-pad"
      style={styles.input}
    />
  );
}

const styles = StyleSheet.create({
  input: {
    height: 44,
    marginVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: "#ffffff25",
    color: "#fff",
  },
});
