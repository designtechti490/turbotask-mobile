import { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Image,
  Linking,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import * as ImagePicker from "expo-image-picker";
import * as DocumentPicker from "expo-document-picker";
import { LinearGradient } from "expo-linear-gradient";
import DraggableFlatList, {
  ScaleDecorator,
} from "react-native-draggable-flatlist";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  CheckCircle2,
  Code2,
  FileText,
  GripVertical,
  Heading1,
  ImagePlus,
  Italic,
  Link,
  List,
  ListOrdered,
  Paperclip,
  Pencil,
  Plus,
  Quote,
  Redo2,
  Strikethrough,
  Trash2,
  Underline,
  Undo2,
  X,
  ZoomIn,
} from "lucide-react-native";
import { supabase } from "../../lib/supabase";
import { useApp } from "../../lib/app-context";
import {
  createAttachmentId,
  getDocumentMimeType,
  getImageMimeType,
  getStoragePathFromSignedUrl,
  parseStorageReference,
} from "../../lib/attachment";

import { DueInput, formatDue, parseDue } from "../../lib/due";

type Task = {
  due_at?: string | null;
  id: string;
  title: string;
  is_completed: boolean;
  sort_order: number;
};

type Attachment = { type: "image" | "document"; name: string; url: string };

const SIGNED_URL_TTL_SECONDS = 60 * 60; // 1 hora por sessão, renovado sob demanda
const signedUrlCache = new Map<string, { url: string; expiresAt: number }>();

function getSignedUrlExpiration() {
  return Date.now() + SIGNED_URL_TTL_SECONDS * 1000;
}

function toStorageUri(bucket: string, path: string): string {
  return `storage://${bucket}/${path.replace(/^\/+/, "")}`;
}

function getStorageRef(
  reference: string,
): { bucket: string; path: string } | null {
  const parsed = parseStorageReference(reference);
  if (parsed) return parsed;

  if (reference.startsWith("http://") || reference.startsWith("https://")) {
    const imagePath = getStoragePathFromSignedUrl(
      reference,
      "task-attachments",
    );
    if (imagePath) return { bucket: "task-attachments", path: imagePath };

    const documentPath = getStoragePathFromSignedUrl(
      reference,
      "task-documents",
    );
    if (documentPath) return { bucket: "task-documents", path: documentPath };
  }

  return null;
}

// Lê os anexos nos dois formatos: markdown (mobile) e JSON do editor (web).
function getAttachments(title: string): Attachment[] {
  const found = new Map<string, Attachment>();

  const readMarkdown = (value: string) => {
    for (const match of value.matchAll(/(!?)\[([^\]]*)\]\(([^)\s]+)\)/g)) {
      found.set(match[3], {
        type: match[1] ? "image" : "document",
        name: match[2],
        url: match[3],
      });
    }
  };

  const readNode = (node: any) => {
    if (node?.type === "img") {
      if (typeof node.storagePath === "string" && node.storagePath) {
        const bucket =
          typeof node.bucket === "string" && node.bucket
            ? node.bucket
            : "task-attachments";
        const uri = toStorageUri(bucket, node.storagePath);
        found.set(uri, {
          type: "image",
          name:
            typeof node.alt === "string" && node.alt
              ? node.alt
              : "Imagem da tarefa",
          url: uri,
        });
      } else if (typeof node.url === "string") {
        found.set(node.url, {
          type: "image",
          name: typeof node.alt === "string" && node.alt ? node.alt : "Anexo",
          url: node.url,
        });
      }
    }
    if (typeof node?.text === "string") readMarkdown(node.text);
    if (Array.isArray(node?.children)) node.children.forEach(readNode);
  };

  try {
    const parsed = JSON.parse(title);
    if (Array.isArray(parsed)) {
      parsed.forEach(readNode);
      return [...found.values()];
    }
  } catch {
    // Não é JSON: segue como texto com markdown.
  }

  readMarkdown(title);
  return [...found.values()];
}

// Confere os primeiros bytes para saber se o arquivo é mesmo uma imagem.
function isImage(bytes: Uint8Array) {
  const starts = (signature: number[], offset = 0) =>
    signature.every((byte, index) => bytes[offset + index] === byte);
  return (
    starts([0xff, 0xd8, 0xff]) || // JPEG
    starts([0x89, 0x50, 0x4e, 0x47]) || // PNG
    starts([0x47, 0x49, 0x46, 0x38]) || // GIF
    (starts([0x52, 0x49, 0x46, 0x46]) && starts([0x57, 0x45, 0x42, 0x50], 8)) // WEBP
  );
}

// Diagnóstico temporário: mostra o que a URL da imagem realmente devolve.
async function inspectImage(url: string) {
  try {
    const response = await fetch(url);
    const bytes = new Uint8Array(await response.arrayBuffer());
    const start = String.fromCharCode(...bytes.slice(0, 60));
    const info = `DIAGNOSTICO status=${response.status} tipo=${response.headers.get("content-type")} tamanho=${bytes.length} inicio=${JSON.stringify(start)}`;
    console.warn(info);
    return info;
  } catch (error) {
    console.warn("DIAGNOSTICO falhou:", String(error));
    return `DIAGNOSTICO falhou: ${String(error)}`;
  }
}

export default function TasksScreen() {
  const { session, workspaceId } = useApp();
  const [tasks, setTasks] = useState<Task[]>([]);
  // O rascunho sobrevive se o Android encerrar o app.
  const [text, setText] = useState(
    () => localStorage.getItem("task-draft") ?? "",
  );
  useEffect(() => {
    localStorage.setItem("task-draft", text);
  }, [text]);
  const [filter, setFilter] = useState<"todas" | "pendentes" | "concluidas">(
    "todas",
  );
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState("");
  const [due, setDue] = useState("");
  const [editDue, setEditDue] = useState("");
  const [previewImage, setPreviewImage] = useState<{
    url: string;
    name: string;
  } | null>(null);
  const [previewError, setPreviewError] = useState(false);
  const [resolvedUrls, setResolvedUrls] = useState<Record<string, string>>({});

  useEffect(() => {
    console.warn("TELA montada");
    return () => console.warn("TELA desmontada");
  }, []);

  const load = useCallback(async () => {
    if (!session) return;
    let query = supabase
      .from("tasks")
      .select("*")
      .eq("user_id", session.user.id);
    query = workspaceId
      ? query.eq("workspace_id", workspaceId)
      : query.is("workspace_id", null);
    const { data, error } = await query
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: false });
    if (error) Alert.alert("Erro ao buscar tarefas", error.message);
    else setTasks((data ?? []) as Task[]);
  }, [session, workspaceId]);

  useEffect(() => {
    queueMicrotask(() => {
      void load();
    });
  }, [load]);

  useEffect(() => {
    const references = new Set<string>();
    for (const value of [...tasks.map((task) => task.title), text, editText]) {
      for (const attachment of getAttachments(value)) {
        references.add(attachment.url);
      }
    }

    const now = Date.now();
    const groupedMissing = new Map<string, Map<string, string[]>>();
    const fromCache: Record<string, string> = {};

    for (const reference of references) {
      if (resolvedUrls[reference]) continue;
      const ref = getStorageRef(reference);
      if (!ref) continue;

      const cacheKey = `${ref.bucket}/${ref.path}`;
      const cached = signedUrlCache.get(cacheKey);
      if (cached && cached.expiresAt > now + 30_000) {
        fromCache[reference] = cached.url;
        continue;
      }

      const bucketMap =
        groupedMissing.get(ref.bucket) ?? new Map<string, string[]>();
      const refList = bucketMap.get(ref.path) ?? [];
      refList.push(reference);
      bucketMap.set(ref.path, refList);
      groupedMissing.set(ref.bucket, bucketMap);
    }

    if (Object.keys(fromCache).length > 0) {
      queueMicrotask(() => {
        setResolvedUrls((current) => ({ ...current, ...fromCache }));
      });
    }

    if (groupedMissing.size === 0) return;

    let active = true;
    void Promise.all(
      Array.from(groupedMissing.entries()).map(async ([bucket, pathMap]) => {
        const paths = Array.from(pathMap.keys());
        const { data, error } = await supabase.storage
          .from(bucket)
          .createSignedUrls(paths, SIGNED_URL_TTL_SECONDS);

        if (error || !data || !active) return;

        const updates: Record<string, string> = {};
        for (const item of data) {
          if (!item.path || !item.signedUrl) continue;
          const cacheKey = `${bucket}/${item.path}`;
          signedUrlCache.set(cacheKey, {
            url: item.signedUrl,
            expiresAt: now + SIGNED_URL_TTL_SECONDS * 1000,
          });
          for (const reference of pathMap.get(item.path) ?? []) {
            updates[reference] = item.signedUrl;
          }
        }

        if (Object.keys(updates).length > 0 && active) {
          setResolvedUrls((current) => ({ ...current, ...updates }));
        }
      }),
    );

    return () => {
      active = false;
    };
  }, [tasks, text, editText, resolvedUrls]);

  const add = async () => {
    if (!text.trim() || !session) return;
    const due_at = parseDue(due);
    if (due_at === undefined)
      return Alert.alert("Data inválida", "Use DD/MM/AAAA HH:MM.");
    const { data, error } = await supabase
      .from("tasks")
      .insert({
        user_id: session.user.id,
        title: text.trim(),
        due_at,
        is_completed: false,
        // menor que todas, para a tarefa nova ficar no topo
        sort_order: Math.min(0, ...tasks.map((task) => task.sort_order)) - 1,
        workspace_id: workspaceId,
      })
      .select()
      .single();
    if (error) Alert.alert("Erro ao criar tarefa", error.message);
    else {
      setTasks((current) => [data as Task, ...current]);
      setText("");
      setDue("");
    }
  };

  const toggle = async (task: Task) => {
    const { error } = await supabase
      .from("tasks")
      .update({ is_completed: !task.is_completed })
      .eq("id", task.id)
      .eq("user_id", session?.user.id);
    if (error) Alert.alert("Erro ao atualizar tarefa", error.message);
    else
      setTasks((current) =>
        current.map((item) =>
          item.id === task.id
            ? { ...item, is_completed: !item.is_completed }
            : item,
        ),
      );
  };

  const remove = async (task: Task) => {
    const { error } = await supabase
      .from("tasks")
      .delete()
      .eq("id", task.id)
      .eq("user_id", session?.user.id);
    if (error) Alert.alert("Erro ao excluir tarefa", error.message);
    else setTasks((current) => current.filter((item) => item.id !== task.id));
  };

  const startEdit = (task: Task) => {
    setEditingId(task.id);
    setEditText(task.title);
    setEditDue(formatDue(task.due_at));
  };

  const saveEdit = async (task: Task) => {
    if (!editText.trim()) return;
    const due_at = parseDue(editDue);
    if (due_at === undefined)
      return Alert.alert("Data inválida", "Use DD/MM/AAAA HH:MM.");
    const { error } = await supabase
      .from("tasks")
      .update({ title: editText.trim(), due_at })
      .eq("id", task.id)
      .eq("user_id", session?.user.id);
    if (error) Alert.alert("Erro ao atualizar tarefa", error.message);
    else {
      setTasks((current) =>
        current.map((item) =>
          item.id === task.id
            ? { ...item, title: editText.trim(), due_at }
            : item,
        ),
      );
      setEditingId(null);
      setEditText("");
    }
  };

  const attachImage = async (taskId?: string) => {
    if (!session) return;
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted)
      return Alert.alert("Permissão necessária", "Autorize o acesso às fotos.");
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.8,
      base64: true,
    });
    if (result.canceled) return;
    const asset = result.assets[0];
    const extension =
      asset.mimeType === "image/png"
        ? "png"
        : asset.mimeType === "image/webp"
          ? "webp"
          : "jpg";
    const path = `${session.user.id}/tasks/${createAttachmentId()}.${extension}`;
    const imageMimeType = getImageMimeType(
      asset.fileName ?? `imagem.${extension}`,
      asset.mimeType,
    );
    if (!asset.base64)
      return Alert.alert(
        "Erro ao anexar imagem",
        "Não foi possível ler a foto selecionada.",
      );
    const bytes = Uint8Array.from(atob(asset.base64), (char) =>
      char.charCodeAt(0),
    ).buffer;
    console.warn(
      `UPLOAD tamanho=${bytes.byteLength} original=${asset.fileSize} inicio=${new Uint8Array(bytes.slice(0, 4))}`,
    );
    if (bytes.byteLength === 0)
      return Alert.alert("Erro ao anexar imagem", "O arquivo lido está vazio.");
    if (bytes.byteLength > 5 * 1024 * 1024)
      return Alert.alert("Imagem muito grande", "O tamanho máximo é 5 MB.");
    const header = new Uint8Array(bytes.slice(0, 12));
    if (!isImage(header))
      return Alert.alert(
        "Formato inválido",
        `O conteúdo não é JPG, PNG, GIF ou WEBP.\nTipo: ${asset.mimeType}\nInício: ${header}`,
      );
    const { error: uploadError } = await supabase.storage
      .from("task-attachments")
      .upload(path, bytes, {
        cacheControl: "3600",
        contentType: imageMimeType,
        upsert: false,
      });
    if (uploadError)
      return Alert.alert("Erro ao anexar imagem", uploadError.message);

    const storageUri = toStorageUri("task-attachments", path);
    const { data: signedData } = await supabase.storage
      .from("task-attachments")
      .createSignedUrl(path, SIGNED_URL_TTL_SECONDS);
    if (signedData?.signedUrl) {
      signedUrlCache.set(`task-attachments/${path}`, {
        url: signedData.signedUrl,
        expiresAt: getSignedUrlExpiration(),
      });
      setResolvedUrls((current) => ({
        ...current,
        [storageUri]: signedData.signedUrl,
      }));
    }

    const markdown = `![Anexo](${storageUri})`;
    if (taskId) {
      const task = tasks.find((item) => item.id === taskId);
      if (!task) return;
      const nextTitle = `${editText.trim()}\n${markdown}`;
      const { error } = await supabase
        .from("tasks")
        .update({ title: nextTitle })
        .eq("id", taskId)
        .eq("user_id", session.user.id);
      if (error) Alert.alert("Erro ao salvar o anexo", error.message);
      else {
        setTasks((current) =>
          current.map((item) =>
            item.id === taskId ? { ...item, title: nextTitle } : item,
          ),
        );
        setEditText((current) => `${current}${current ? "\n" : ""}${markdown}`);
      }
    } else {
      setText((current) => `${current}${current ? "\n" : ""}${markdown}`);
    }
  };

  const attachDocument = async (taskId?: string) => {
    if (!session) return;
    console.warn("DOC 1: abrindo o seletor");
    const result = await DocumentPicker.getDocumentAsync({
      type: [
        "application/pdf",
        "application/msword",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "application/vnd.ms-excel",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "application/vnd.ms-powerpoint",
        "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        "text/plain",
        "text/csv",
        "text/markdown",
        "text/x-markdown",
      ],
      base64: true,
      copyToCacheDirectory: true,
      multiple: false,
    });
    console.warn(`DOC 2: seletor retornou, cancelado=${result.canceled}`);
    if (result.canceled) return;
    const asset = result.assets[0];
    if ((asset.size ?? 0) > 10 * 1024 * 1024)
      return Alert.alert("Documento muito grande", "O tamanho máximo é 10 MB.");
    const extension = asset.name.split(".").pop()?.toLowerCase() || "pdf";
    const path = `${session.user.id}/tasks/documents/${createAttachmentId()}.${extension}`;
    const documentMimeType = getDocumentMimeType(asset.name, asset.mimeType);
    // O React Native envia o arquivo direto do disco, sem carregá-lo no JS.
    const form = new FormData();
    form.append("", {
      uri: asset.uri,
      name: asset.name,
      type: documentMimeType,
    } as any);
    console.warn(`DOC 3: enviando ${asset.size} bytes`);
    const { error: uploadError } = await supabase.storage
      .from("task-documents")
      .upload(path, form, {
        cacheControl: "3600",
        upsert: false,
      });
    console.warn(`DOC 4: envio terminou, erro=${uploadError?.message}`);
    if (uploadError)
      return Alert.alert(
        "Não foi possível anexar o documento",
        uploadError.message,
      );

    const storageUri = toStorageUri("task-documents", path);
    const { data: signedData } = await supabase.storage
      .from("task-documents")
      .createSignedUrl(path, SIGNED_URL_TTL_SECONDS);
    if (signedData?.signedUrl) {
      signedUrlCache.set(`task-documents/${path}`, {
        url: signedData.signedUrl,
        expiresAt: getSignedUrlExpiration(),
      });
      setResolvedUrls((current) => ({
        ...current,
        [storageUri]: signedData.signedUrl,
      }));
    }

    const markdown = `[${asset.name}](${storageUri})`;
    if (taskId) {
      const task = tasks.find((item) => item.id === taskId);
      if (!task) return;
      const nextTitle = `${editText.trim()}\n${markdown}`;
      const { error } = await supabase
        .from("tasks")
        .update({ title: nextTitle })
        .eq("id", taskId)
        .eq("user_id", session.user.id);
      if (!error) {
        setTasks((current) =>
          current.map((item) =>
            item.id === taskId ? { ...item, title: nextTitle } : item,
          ),
        );
        setEditText((current) => `${current}${current ? "\n" : ""}${markdown}`);
      }
    } else {
      setText((current) => `${current}${current ? "\n" : ""}${markdown}`);
    }
  };

  const visible = tasks.filter(
    (task) =>
      filter === "todas" ||
      (filter === "concluidas" ? task.is_completed : !task.is_completed),
  );

  const taskContent = (title: string) => {
    try {
      const parsed = JSON.parse(title);
      if (Array.isArray(parsed)) {
        return parsed
          .map((node: any) => {
            if (typeof node.text === "string") return node.text;
            if (Array.isArray(node.children))
              return node.children
                .map((child: any) => child.text ?? "")
                .join("");
            return "";
          })
          .join("\n");
      }
    } catch {}
    return title;
  };

  const resolveAttachmentUrl = (url: string) => resolvedUrls[url] ?? "";

  const renewAttachmentUrl = async (reference: string) => {
    const ref = getStorageRef(reference);
    if (!ref) return reference.startsWith("http") ? reference : null;

    const { data } = await supabase.storage
      .from(ref.bucket)
      .createSignedUrl(ref.path, SIGNED_URL_TTL_SECONDS);
    if (data?.signedUrl) {
      signedUrlCache.set(`${ref.bucket}/${ref.path}`, {
        url: data.signedUrl,
        expiresAt: getSignedUrlExpiration(),
      });
      setResolvedUrls((current) => ({
        ...current,
        [reference]: data.signedUrl,
      }));
      return data.signedUrl;
    }
    return null;
  };

  const openImagePreview = async (reference: string, name: string) => {
    setPreviewError(false);
    const resolvedUrl =
      (await renewAttachmentUrl(reference)) ??
      resolvedUrls[reference] ??
      reference;
    setPreviewImage({ url: resolvedUrl, name });
  };

  const openDocument = async (reference: string) => {
    const url =
      resolvedUrls[reference] ?? (await renewAttachmentUrl(reference));
    if (url) {
      await Linking.openURL(url);
    } else {
      Alert.alert(
        "Erro ao abrir documento",
        "Não foi possível gerar o link do arquivo.",
      );
    }
  };

  const taskToolbar = (taskId?: string) => (
    <View style={styles.toolbar}>
      {[
        { title: "Desfazer", Icon: Undo2, prefix: "" },
        { title: "Refazer", Icon: Redo2, prefix: "" },
        { title: "Negrito", Icon: Bold, prefix: "**" },
        { title: "Italico", Icon: Italic, prefix: "_" },
        { title: "Sublinhado", Icon: Underline, prefix: "__" },
        { title: "Tachado", Icon: Strikethrough, prefix: "~~" },
        { title: "Codigo", Icon: Code2, prefix: "`" },
        { title: "Titulo", Icon: Heading1, prefix: "# " },
        { title: "Citacao", Icon: Quote, prefix: "> " },
        { title: "Lista", Icon: List, prefix: "- " },
        { title: "Lista numerada", Icon: ListOrdered, prefix: "1. " },
        { title: "Alinhar a esquerda", Icon: AlignLeft, prefix: "" },
        { title: "Centralizar", Icon: AlignCenter, prefix: "" },
        { title: "Alinhar a direita", Icon: AlignRight, prefix: "" },
        { title: "Inserir link", Icon: Link, prefix: "" },
      ].map(({ title, Icon, prefix }) => (
        <Pressable
          key={title}
          accessibilityLabel={title}
          onPress={() => {
            if (!taskId) {
              setText((current) => `${current}${prefix}`);
            } else {
              setEditText((current) => `${current}${prefix}`);
            }
          }}
          style={styles.tool}
        >
          <Icon size={16} color="#dbeafe" />
        </Pressable>
      ))}
      <Pressable
        accessibilityLabel="Anexar imagem"
        onPress={() =>
          void attachImage(taskId).catch((error) =>
            Alert.alert(
              "Erro ao anexar imagem",
              String(error?.message ?? error),
            ),
          )
        }
        style={styles.tool}
      >
        <ImagePlus size={16} color="#dbeafe" />
      </Pressable>
      <Pressable
        accessibilityLabel="Anexar documento"
        onPress={() =>
          void attachDocument(taskId).catch((error) =>
            Alert.alert(
              "Erro ao anexar documento",
              String(error?.message ?? error),
            ),
          )
        }
        style={styles.tool}
      >
        <Paperclip size={16} color="#dbeafe" />
      </Pressable>
    </View>
  );

  return (
    <LinearSafeView>
      <SafeAreaView style={styles.safe}>
        <View style={styles.editorCard}>
          <Text style={styles.editorLabel}>Digite o nome da sua tarefa:</Text>
          {taskToolbar()}
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder="Ler, Estudar, Tomar remédios..."
            placeholderTextColor="#93c5fd"
            multiline
            style={styles.input}
          />
          <DueInput value={due} onChange={setDue} />
          <Pressable onPress={add} style={styles.addButton}>
            <Plus size={18} color="#172554" />
            <Text style={styles.addText}>Criar</Text>
          </Pressable>
        </View>

        <View style={styles.taskSummary}>
          <Text style={styles.createdCount}>
            Tarefas criadas: {tasks.length}
          </Text>
          <Text style={styles.completedCount}>
            Concluídas: {tasks.filter((task) => task.is_completed).length} de{" "}
            {tasks.length}
          </Text>
        </View>
        <View style={styles.filters}>
          {(["todas", "pendentes", "concluidas"] as const).map((item) => (
            <Pressable
              key={item}
              onPress={() => setFilter(item)}
              style={[styles.filter, filter === item && styles.filterActive]}
            >
              <Text
                style={[
                  styles.filterText,
                  filter === item && styles.filterTextActive,
                ]}
              >
                {item === "concluidas"
                  ? "Concluídas"
                  : item[0].toUpperCase() + item.slice(1)}
              </Text>
            </Pressable>
          ))}
        </View>

        {visible.length === 0 ? (
          <View style={styles.empty}>
            <View style={styles.emptyIcon}>
              <Text style={styles.emptyEmoji}>🚀</Text>
            </View>
            <Text style={styles.emptyText}>Sua lista está limpa!</Text>
            <Text style={styles.emptyHint}>
              Que tal adicionar uma nova tarefa?
            </Text>
          </View>
        ) : (
          <DraggableFlatList
            data={visible}
            keyExtractor={(item) => item.id}
            containerStyle={styles.list}
            onDragEnd={({ data }) => {
              setTasks(data);
              void Promise.all(
                data.map((item, sortOrder) =>
                  supabase
                    .from("tasks")
                    .update({ sort_order: sortOrder })
                    .eq("id", item.id)
                    .eq("user_id", session?.user.id),
                ),
              );
            }}
            renderItem={({ item, drag, isActive }) => (
              <ScaleDecorator>
                <View style={[styles.task, isActive && styles.taskDragging]}>
                  <Pressable
                    onLongPress={drag}
                    onPressIn={drag}
                    style={styles.dragColumn}
                  >
                    <GripVertical size={20} color="#ffffff70" />
                  </Pressable>
                  {editingId === item.id ? (
                    <View style={styles.editArea}>
                      <TextInput
                        value={editText}
                        onChangeText={setEditText}
                        multiline
                        autoFocus
                        style={styles.editInput}
                      />
                      {taskToolbar(item.id)}
                      <DueInput value={editDue} onChange={setEditDue} />
                      <View style={styles.editToolbar}>
                        <Pressable
                          onPress={() => void saveEdit(item)}
                          style={styles.saveButton}
                        >
                          <Text style={styles.saveText}>Salvar</Text>
                        </Pressable>
                      </View>
                    </View>
                  ) : (
                    <View style={styles.taskContent}>
                      <Text
                        style={[
                          styles.taskText,
                          item.is_completed && styles.taskDone,
                        ]}
                      >
                        {taskContent(item.title)
                          .replace(/!\[[^\]]*\]\([^)]+\)/g, "")
                          .replace(/(?<!\!)\[([^\]]*)\]\([^)]+\)/g, "")
                          .trim()}
                      </Text>
                      {!!item.due_at && (
                        <Text
                          style={{
                            color: "#bfdbfe",
                            fontSize: 12,
                            marginTop: 4,
                          }}
                        >
                          {formatDue(item.due_at)}
                        </Text>
                      )}
                      {getAttachments(item.title).map((attachment) => {
                        const resolvedUri = resolveAttachmentUrl(
                          attachment.url,
                        );
                        return attachment.type === "image" ? (
                          <Pressable
                            key={attachment.url}
                            onPress={() =>
                              void openImagePreview(
                                attachment.url,
                                attachment.name || "Imagem da tarefa",
                              )
                            }
                            style={styles.attachment}
                          >
                            {resolvedUri ? (
                              <Image
                                source={{ uri: resolvedUri }}
                                style={styles.attachmentImage}
                                resizeMethod="resize"
                                resizeMode="contain"
                                onError={(event) => {
                                  console.warn(
                                    "Falha na miniatura:",
                                    event.nativeEvent.error,
                                  );
                                }}
                              />
                            ) : (
                              <View style={styles.attachmentPlaceholder}>
                                <Text style={styles.attachmentPlaceholderText}>
                                  Carregando...
                                </Text>
                              </View>
                            )}
                            <View style={styles.zoomBadge}>
                              <ZoomIn size={16} color="#fff" />
                            </View>
                          </Pressable>
                        ) : (
                          <Pressable
                            key={attachment.url}
                            onPress={() => void openDocument(attachment.url)}
                            style={styles.documentAttachment}
                          >
                            <FileText size={18} color="#bfdbfe" />
                            <Text numberOfLines={1} style={styles.documentName}>
                              {attachment.name}
                            </Text>
                            <Text style={styles.documentOpen}>Abrir</Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  )}
                  <View style={styles.taskActions}>
                    {editingId !== item.id && (
                      <Pressable
                        onPress={() => startEdit(item)}
                        style={styles.actionButton}
                      >
                        <Pencil size={16} color="#fff" />
                      </Pressable>
                    )}
                    <Pressable
                      onPress={() => void toggle(item)}
                      style={styles.actionButton}
                    >
                      <CheckCircle2
                        size={18}
                        color={item.is_completed ? "#86efac" : "#fff"}
                      />
                    </Pressable>
                    <Pressable
                      onPress={() =>
                        Alert.alert(
                          "Excluir tarefa?",
                          "Essa ação não pode ser desfeita.",
                          [
                            { text: "Cancelar", style: "cancel" },
                            {
                              text: "Excluir",
                              style: "destructive",
                              onPress: () => void remove(item),
                            },
                          ],
                        )
                      }
                      style={styles.actionButton}
                    >
                      <Trash2 size={17} color="#fca5a5" />
                    </Pressable>
                  </View>
                </View>
              </ScaleDecorator>
            )}
          />
        )}
      </SafeAreaView>
      <Modal
        visible={previewImage !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setPreviewImage(null)}
      >
        <View style={styles.imageModalBackdrop}>
          <View style={styles.imageModal}>
            <View style={styles.imageModalHeader}>
              <Text numberOfLines={1} style={styles.imageModalTitle}>
                {previewImage?.name ?? "Imagem da tarefa"}
              </Text>
              <Pressable
                onPress={() => setPreviewImage(null)}
                accessibilityLabel="Fechar imagem"
                style={styles.imageModalClose}
              >
                <X size={20} color="#fff" />
              </Pressable>
            </View>
            {previewImage && (
              <View style={styles.imageModalContent}>
                <Image
                  source={{ uri: previewImage.url }}
                  style={styles.imageModalImage}
                  resizeMode="contain"
                  onLoad={() => {
                    setPreviewError(false);
                  }}
                  onError={(event) => {
                    console.warn("Falha no modal:", event.nativeEvent.error);
                    const reason = event.nativeEvent.error;
                    void inspectImage(previewImage.url).then((info) =>
                      Alert.alert(
                        "Erro ao abrir imagem",
                        `${reason}\n\n${info}`,
                      ),
                    );
                    setPreviewError(true);
                  }}
                />
                {previewError && (
                  <View style={styles.imageModalError}>
                    <Text style={styles.imageModalErrorText}>
                      Não foi possível carregar esta imagem.
                    </Text>
                  </View>
                )}
              </View>
            )}
          </View>
        </View>
      </Modal>
    </LinearSafeView>
  );
}

function LinearSafeView({ children }: { children: React.ReactNode }) {
  return (
    <LinearGradient
      colors={["#2563eb", "#7c3aed"]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={{ flex: 1 }}
    >
      {children}
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  menuButton: {
    width: 48,
    height: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#ffffff1f",
    backgroundColor: "#17255499",
    alignItems: "center",
    justifyContent: "center",
  },
  menuText: { color: "#fff", fontSize: 19 },
  workspace: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#ffffff1f",
    backgroundColor: "#17255499",
    paddingHorizontal: 12,
    justifyContent: "center",
  },
  workspaceName: { color: "#fff", fontWeight: "800" },
  workspaceMeta: { position: "absolute", right: 12, color: "#ffffff99" },
  adminButton: {
    borderRadius: 10,
    backgroundColor: "#ffffff18",
    height: 48,
    justifyContent: "center",
    paddingHorizontal: 10,
  },
  adminText: { color: "#fff", fontSize: 12, fontWeight: "700" },
  filters: {
    marginHorizontal: 16,
    marginVertical: 8,
    height: 34,
    borderRadius: 9,
    backgroundColor: "#17255480",
    padding: 3,
    flexDirection: "row",
  },
  taskSummary: {
    marginHorizontal: 16,
    marginTop: 2,
    marginBottom: 6,
    flexDirection: "row",
    justifyContent: "space-between",
  },
  createdCount: { color: "#bfdbfe", fontSize: 12, fontWeight: "800" },
  completedCount: { color: "#ddd6fe", fontSize: 12, fontWeight: "800" },
  filter: {
    flex: 1,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  filterActive: { backgroundColor: "#fff" },
  filterText: { color: "#ffffffb3", fontSize: 12, fontWeight: "800" },
  filterTextActive: { color: "#172554" },
  editorCard: {
    marginHorizontal: 16,
    marginBottom: 12,
    borderRadius: 16,
    backgroundColor: "#172554",
    borderWidth: 1,
    borderColor: "#ffffff12",
    padding: 14,
    gap: 8,
  },
  editorLabel: { color: "#fff", fontSize: 15, fontWeight: "800" },
  toolbar: {
    width: "100%",
    minHeight: 36,
    borderRadius: 8,
    backgroundColor: "#ffffff10",
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    paddingHorizontal: 4,
    paddingVertical: 4,
    gap: 4,
  },
  tool: {
    minWidth: 32,
    height: 28,
    borderRadius: 6,
    alignItems: "center",
    justifyContent: "center",
  },
  toolText: { color: "#fff", fontSize: 12, fontWeight: "900" },
  boldTool: { fontWeight: "900" },
  italicTool: { fontStyle: "italic" },
  input: {
    minHeight: 74,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#2563eb",
    backgroundColor: "#172554",
    paddingHorizontal: 12,
    paddingTop: 10,
    color: "#fff",
    textAlignVertical: "top",
  },
  addButton: {
    height: 44,
    borderRadius: 9,
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 6,
  },
  addText: { color: "#172554", fontSize: 14, fontWeight: "900" },
  list: { paddingHorizontal: 16, paddingBottom: 24 },
  task: {
    minHeight: 58,
    marginBottom: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#ffffff20",
    backgroundColor: "#172554aa",
    flexDirection: "row",
    alignItems: "flex-start",
    padding: 10,
  },
  taskDragging: {
    borderColor: "#93c5fd",
    backgroundColor: "#1d4ed8aa",
    transform: [{ scale: 1.02 }],
  },
  dragColumn: { width: 28, alignItems: "center", marginRight: 4, marginTop: 2 },
  dragHandle: { color: "#ffffff70", fontSize: 18, height: 22 },
  moveButton: {
    width: 24,
    height: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  moveText: { color: "#bfdbfe", fontSize: 8 },
  check: {
    width: 24,
    height: 24,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: "#ffffff80",
    alignItems: "center",
    justifyContent: "center",
  },
  checkDone: { backgroundColor: "#22c55e", borderColor: "#22c55e" },
  checkText: { color: "#fff", fontWeight: "900" },
  taskContent: { flex: 1, marginHorizontal: 8 },
  taskText: { color: "#fff", fontSize: 15 },
  attachment: {
    marginTop: 8,
    width: "100%",
    height: 150,
    borderRadius: 10,
    overflow: "hidden",
    backgroundColor: "#0f172a",
  },
  attachmentImage: { width: "100%", height: "100%", resizeMode: "cover" },
  attachmentPlaceholder: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#0f172a",
  },
  attachmentPlaceholderText: {
    color: "#bfdbfe",
    fontSize: 12,
  },
  zoomBadge: {
    position: "absolute",
    right: 8,
    bottom: 8,
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "#020617cc",
    alignItems: "center",
    justifyContent: "center",
  },
  documentAttachment: {
    marginTop: 8,
    minHeight: 44,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: "#ffffff20",
    backgroundColor: "#ffffff10",
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 10,
    gap: 8,
  },
  documentIcon: { color: "#bfdbfe", fontSize: 18 },
  documentName: { flex: 1, color: "#fff", fontSize: 12, fontWeight: "700" },
  documentOpen: { color: "#93c5fd", fontSize: 11, fontWeight: "800" },
  taskActions: { flexDirection: "row", alignItems: "center", gap: 2 },
  actionButton: {
    width: 30,
    height: 34,
    alignItems: "center",
    justifyContent: "center",
  },
  actionText: { color: "#fff", fontSize: 15, fontWeight: "900" },
  editArea: { flex: 1, marginHorizontal: 8 },
  editInput: {
    minHeight: 68,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#ffffff30",
    backgroundColor: "#0f172acc",
    color: "#fff",
    padding: 8,
    textAlignVertical: "top",
  },
  editToolbar: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 6,
    marginTop: 6,
  },
  editTool: {
    height: 34,
    borderRadius: 8,
    backgroundColor: "#ffffff12",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 10,
  },
  editToolText: { color: "#fff", fontSize: 12 },
  saveButton: {
    height: 34,
    borderRadius: 8,
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
  },
  saveText: { color: "#172554", fontSize: 12, fontWeight: "900" },
  taskDone: { textDecorationLine: "line-through", color: "#ffffff99" },
  delete: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
  },
  deleteText: { color: "#fca5a5", fontSize: 24 },
  empty: {
    alignItems: "center",
    marginTop: 30,
    paddingHorizontal: 24,
    textAlign: "center",
  },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: "#ffffff18",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  emptyEmoji: { fontSize: 36, lineHeight: 42 },
  emptyText: { color: "#fff", fontSize: 17, fontWeight: "900" },
  emptyHint: {
    color: "#ffffff99",
    fontSize: 13,
    marginTop: 4,
    textAlign: "center",
  },
  imageModalBackdrop: {
    flex: 1,
    backgroundColor: "#020617d9",
    alignItems: "center",
    justifyContent: "center",
    padding: 16,
  },
  imageModal: {
    width: "100%",
    maxWidth: 620,
    height: "80%",
    borderRadius: 18,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "#ffffff1f",
    backgroundColor: "#172554",
  },
  imageModalHeader: {
    height: 52,
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: 1,
    borderBottomColor: "#ffffff14",
    paddingLeft: 14,
    paddingRight: 8,
  },
  imageModalTitle: { flex: 1, color: "#fff", fontSize: 13, fontWeight: "800" },
  imageModalClose: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: "#ffffff12",
    alignItems: "center",
    justifyContent: "center",
    marginLeft: 8,
  },
  imageModalContent: {
    flex: 1,
    padding: 12,
    backgroundColor: "#020617",
  },
  imageModalImage: { width: "100%", height: "100%" },
  imageModalError: {
    ...StyleSheet.absoluteFill,
    zIndex: 3,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#020617",
    padding: 20,
  },
  imageModalErrorText: {
    color: "#fca5a5",
    fontSize: 13,
    fontWeight: "800",
    textAlign: "center",
  },
  modalBackdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "#020617aa",
    alignItems: "center",
    justifyContent: "center",
    padding: 16,
  },
  modal: {
    width: "100%",
    maxWidth: 390,
    borderRadius: 18,
    backgroundColor: "#172554",
    borderWidth: 1,
    borderColor: "#ffffff1f",
    padding: 18,
  },
  modalTitle: {
    color: "#fff",
    fontSize: 20,
    fontWeight: "900",
    marginBottom: 12,
  },
  workspaceOption: {
    height: 44,
    borderRadius: 8,
    backgroundColor: "#ffffff10",
    justifyContent: "center",
    paddingHorizontal: 12,
    marginBottom: 6,
  },
  workspaceOptionText: { color: "#fff", fontWeight: "700" },
  modalInput: {
    height: 46,
    borderRadius: 8,
    backgroundColor: "#fff",
    marginTop: 8,
    paddingHorizontal: 12,
    color: "#0f172a",
  },
  modalPrimary: {
    height: 46,
    borderRadius: 8,
    backgroundColor: "#fff",
    marginTop: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  modalPrimaryText: { color: "#172554", fontWeight: "900" },
  modalClose: { height: 40, alignItems: "center", justifyContent: "center" },
  modalCloseText: { color: "#ffffff99" },
});
