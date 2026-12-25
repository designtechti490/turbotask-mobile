import { useEffect, useState } from 'react';
import { Alert, Image, Linking, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import { LinearGradient } from 'expo-linear-gradient';
import DraggableFlatList, { ScaleDecorator } from 'react-native-draggable-flatlist';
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
} from 'lucide-react-native';
import { supabase } from '../../lib/supabase';
import { useApp } from '../../lib/app-context';

type Task = { id: string; title: string; is_completed: boolean; sort_order: number };

export default function TasksScreen() {
  const { session, workspaceId } = useApp();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [text, setText] = useState('');
  const [filter, setFilter] = useState<'todas' | 'pendentes' | 'concluidas'>('todas');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');

  const load = async () => {
    if (!session) return;
    let query = supabase.from('tasks').select('*').eq('user_id', session.user.id);
    query = workspaceId ? query.eq('workspace_id', workspaceId) : query.is('workspace_id', null);
    const { data, error } = await query.order('sort_order', { ascending: true }).order('created_at', { ascending: false });
    if (error) Alert.alert('Erro ao buscar tarefas', error.message);
    else setTasks((data ?? []) as Task[]);
  };

  useEffect(() => { queueMicrotask(() => { void load(); }); }, [session?.user.id, workspaceId]);

  const add = async () => {
    if (!text.trim() || !session) return;
    const { data, error } = await supabase.from('tasks').insert({
      user_id: session.user.id,
      title: text.trim(),
      is_completed: false,
      sort_order: tasks.length,
      workspace_id: workspaceId,
    }).select().single();
    if (error) Alert.alert('Erro ao criar tarefa', error.message);
    else {
      setTasks((current) => [data as Task, ...current]);
      setText('');
    }
  };

  const toggle = async (task: Task) => {
    const { error } = await supabase.from('tasks').update({ is_completed: !task.is_completed }).eq('id', task.id).eq('user_id', session?.user.id);
    if (error) Alert.alert('Erro ao atualizar tarefa', error.message);
    else setTasks((current) => current.map((item) => item.id === task.id ? { ...item, is_completed: !item.is_completed } : item));
  };

  const remove = async (task: Task) => {
    const { error } = await supabase.from('tasks').delete().eq('id', task.id).eq('user_id', session?.user.id);
    if (error) Alert.alert('Erro ao excluir tarefa', error.message);
    else setTasks((current) => current.filter((item) => item.id !== task.id));
  };

  const startEdit = (task: Task) => {
    setEditingId(task.id);
    setEditText(task.title);
  };

  const saveEdit = async (task: Task) => {
    if (!editText.trim()) return;
    const { error } = await supabase.from('tasks').update({ title: editText.trim() }).eq('id', task.id).eq('user_id', session?.user.id);
    if (error) Alert.alert('Erro ao atualizar tarefa', error.message);
    else {
      setTasks((current) => current.map((item) => item.id === task.id ? { ...item, title: editText.trim() } : item));
      setEditingId(null);
      setEditText('');
    }
  };

  const attachImage = async (taskId?: string) => {
    if (!session) return;
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) return Alert.alert('Permissão necessária', 'Autorize o acesso às fotos.');
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });
    if (result.canceled) return;
    const asset = result.assets[0];
    const extension = asset.mimeType === 'image/png' ? 'png' : asset.mimeType === 'image/webp' ? 'webp' : 'jpg';
    const path = `${session.user.id}/${crypto.randomUUID()}.${extension}`;
    const response = await fetch(asset.uri);
    const blob = await response.blob();
    const { error: uploadError } = await supabase.storage.from('task-attachments').upload(path, blob, {
      cacheControl: '3600',
      contentType: asset.mimeType ?? 'image/jpeg',
      upsert: false,
    });
    if (uploadError) return Alert.alert('Erro ao anexar imagem', uploadError.message);
    const { data } = await supabase.storage.from('task-attachments').createSignedUrl(path, 60 * 60 * 24);
    if (!data?.signedUrl) return;
    const markdown = `![Anexo](${data.signedUrl})`;
    if (taskId) {
      const task = tasks.find((item) => item.id === taskId);
      if (!task) return;
      const nextTitle = `${task.title.trim()}\n${markdown}`;
      const { error } = await supabase.from('tasks').update({ title: nextTitle }).eq('id', taskId).eq('user_id', session.user.id);
      if (!error) setTasks((current) => current.map((item) => item.id === taskId ? { ...item, title: nextTitle } : item));
    } else {
      setText((current) => `${current}${current ? '\n' : ''}${markdown}`);
    }
  };

  const attachDocument = async (taskId?: string) => {
    if (!session) return;
    const result = await DocumentPicker.getDocumentAsync({
      type: [
        'application/pdf',
        'application/msword',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'application/vnd.ms-excel',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'application/vnd.ms-powerpoint',
        'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        'text/plain',
        'text/csv',
        'text/markdown',
        'text/x-markdown',
      ],
      copyToCacheDirectory: true,
      multiple: false,
    });
    if (result.canceled) return;
    const asset = result.assets[0];
    if ((asset.size ?? 0) > 10 * 1024 * 1024) return Alert.alert('Documento muito grande', 'O tamanho máximo é 10 MB.');
    const extension = asset.name.split('.').pop()?.toLowerCase() || 'pdf';
    const path = `${session.user.id}/tasks/documents/${crypto.randomUUID()}.${extension}`;
    const response = await fetch(asset.uri);
    const blob = await response.blob();
    const { error: uploadError } = await supabase.storage.from('task-documents').upload(path, blob, {
      cacheControl: '3600',
      contentType: asset.mimeType ?? 'application/octet-stream',
      upsert: false,
    });
    if (uploadError) return Alert.alert('Não foi possível anexar o documento', uploadError.message);
    const { data } = await supabase.storage.from('task-documents').createSignedUrl(path, 60 * 60 * 24);
    if (!data?.signedUrl) return;
    const markdown = `[${asset.name}](${data.signedUrl})`;
    if (taskId) {
      const task = tasks.find((item) => item.id === taskId);
      if (!task) return;
      const nextTitle = `${task.title.trim()}\n${markdown}`;
      const { error } = await supabase.from('tasks').update({ title: nextTitle }).eq('id', taskId).eq('user_id', session.user.id);
      if (!error) setTasks((current) => current.map((item) => item.id === taskId ? { ...item, title: nextTitle } : item));
    } else {
      setText((current) => `${current}${current ? '\n' : ''}${markdown}`);
    }
  };

  const visible = tasks.filter((task) =>
    filter === 'todas' || (filter === 'concluidas' ? task.is_completed : !task.is_completed));

  const taskContent = (title: string) => {
    try {
      const parsed = JSON.parse(title);
      if (Array.isArray(parsed)) {
        return parsed.map((node: any) => {
          if (typeof node.text === 'string') return node.text;
          if (Array.isArray(node.children)) return node.children.map((child: any) => child.text ?? '').join('');
          return '';
        }).join('\n');
      }
    } catch {}
    return title;
  };

  const attachments = (title: string) => {
    const images = [...title.matchAll(/!\[([^\]]*)\]\((https?:\/\/[^)\s]+)\)/g)].map((match) => ({ type: 'image' as const, name: match[1], url: match[2] }));
    const documents = [...title.matchAll(/(?<!\!)\[([^\]]*)\]\((https?:\/\/[^)\s]+)\)/g)].map((match) => ({ type: 'document' as const, name: match[1], url: match[2] }));
    return [...images, ...documents];
  };

  const taskToolbar = (taskId?: string) => (
    <View style={styles.toolbar}>
      {[
        { title: 'Desfazer', Icon: Undo2, prefix: '' },
        { title: 'Refazer', Icon: Redo2, prefix: '' },
        { title: 'Negrito', Icon: Bold, prefix: '**' },
        { title: 'Italico', Icon: Italic, prefix: '_' },
        { title: 'Sublinhado', Icon: Underline, prefix: '__' },
        { title: 'Tachado', Icon: Strikethrough, prefix: '~~' },
        { title: 'Codigo', Icon: Code2, prefix: '`' },
        { title: 'Titulo', Icon: Heading1, prefix: '# ' },
        { title: 'Citacao', Icon: Quote, prefix: '> ' },
        { title: 'Lista', Icon: List, prefix: '- ' },
        { title: 'Lista numerada', Icon: ListOrdered, prefix: '1. ' },
        { title: 'Alinhar a esquerda', Icon: AlignLeft, prefix: '' },
        { title: 'Centralizar', Icon: AlignCenter, prefix: '' },
        { title: 'Alinhar a direita', Icon: AlignRight, prefix: '' },
        { title: 'Inserir link', Icon: Link, prefix: '' },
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
      <Pressable accessibilityLabel="Anexar imagem" onPress={() => void attachImage(taskId)} style={styles.tool}>
        <ImagePlus size={16} color="#dbeafe" />
      </Pressable>
      <Pressable accessibilityLabel="Anexar documento" onPress={() => void attachDocument(taskId)} style={styles.tool}>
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
          <TextInput value={text} onChangeText={setText} placeholder="Ler, Estudar, Tomar remédios..." placeholderTextColor="#93c5fd" multiline style={styles.input} />
          <Pressable onPress={add} style={styles.addButton}><Plus size={18} color="#172554" /><Text style={styles.addText}>Criar</Text></Pressable>
        </View>

        <View style={styles.taskSummary}>
          <Text style={styles.createdCount}>Tarefas criadas: {tasks.length}</Text>
          <Text style={styles.completedCount}>Concluídas: {tasks.filter((task) => task.is_completed).length} de {tasks.length}</Text>
        </View>
        <View style={styles.filters}>
          {(['todas', 'pendentes', 'concluidas'] as const).map((item) => (
            <Pressable key={item} onPress={() => setFilter(item)} style={[styles.filter, filter === item && styles.filterActive]}>
              <Text style={[styles.filterText, filter === item && styles.filterTextActive]}>{item === 'concluidas' ? 'Concluídas' : item[0].toUpperCase() + item.slice(1)}</Text>
            </Pressable>
          ))}
        </View>

        {visible.length === 0 ? (
          <Text style={styles.empty}>Sua lista está limpa! Que tal adicionar uma nova tarefa?</Text>
        ) : (
          <DraggableFlatList
            data={visible}
            keyExtractor={(item) => item.id}
            containerStyle={styles.list}
            onDragEnd={({ data }) => {
              setTasks(data);
              void Promise.all(data.map((item, sortOrder) =>
                supabase.from('tasks').update({ sort_order: sortOrder }).eq('id', item.id).eq('user_id', session?.user.id),
              ));
            }}
            renderItem={({ item, drag, isActive }) => (
              <ScaleDecorator>
                <View style={[styles.task, isActive && styles.taskDragging]}>
                  <Pressable onLongPress={drag} onPressIn={drag} style={styles.dragColumn}>
                    <GripVertical size={20} color="#ffffff70" />
                  </Pressable>
                  {editingId === item.id ? (
                    <View style={styles.editArea}>
                      <TextInput value={editText} onChangeText={setEditText} multiline autoFocus style={styles.editInput} />
                      {taskToolbar(item.id)}
                      <View style={styles.editToolbar}>
                        <Pressable onPress={() => void saveEdit(item)} style={styles.saveButton}><Text style={styles.saveText}>Salvar</Text></Pressable>
                      </View>
                    </View>
                  ) : (
                    <View style={styles.taskContent}>
                      <Text style={[styles.taskText, item.is_completed && styles.taskDone]}>{taskContent(item.title).replace(/!\[[^\]]*\]\(https?:\/\/[^)]+\)/g, '').replace(/(?<!\!)\[([^\]]*)\]\(https?:\/\/[^)]+\)/g, '').trim()}</Text>
                      {attachments(item.title).map((attachment) => attachment.type === 'image' ? (
                        <Pressable key={attachment.url} onPress={() => void Linking.openURL(attachment.url)} style={styles.attachment}>
                          <Image source={{ uri: attachment.url }} style={styles.attachmentImage} />
                        </Pressable>
                      ) : (
                        <Pressable key={attachment.url} onPress={() => void Linking.openURL(attachment.url)} style={styles.documentAttachment}>
                          <FileText size={18} color="#bfdbfe" />
                          <Text numberOfLines={1} style={styles.documentName}>{attachment.name}</Text>
                          <Text style={styles.documentOpen}>Abrir</Text>
                        </Pressable>
                      ))}
                    </View>
                  )}
                  <View style={styles.taskActions}>
                    {editingId !== item.id && (
                      <Pressable onPress={() => startEdit(item)} style={styles.actionButton}><Pencil size={16} color="#fff" /></Pressable>
                    )}
                    <Pressable onPress={() => void toggle(item)} style={styles.actionButton}><CheckCircle2 size={18} color={item.is_completed ? '#86efac' : '#fff'} /></Pressable>
                    <Pressable onPress={() => Alert.alert('Excluir tarefa?', 'Essa ação não pode ser desfeita.', [{ text: 'Cancelar', style: 'cancel' }, { text: 'Excluir', style: 'destructive', onPress: () => void remove(item) }])} style={styles.actionButton}><Trash2 size={17} color="#fca5a5" /></Pressable>
                  </View>
                </View>
              </ScaleDecorator>
            )}
          />
        )}

      </SafeAreaView>
    </LinearSafeView>
  );
}

function LinearSafeView({ children }: { children: React.ReactNode }) {
  return <LinearGradient colors={['#2563eb', '#7c3aed']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ flex: 1 }}>{children}</LinearGradient>;
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingTop: 8 },
  menuButton: { width: 48, height: 48, borderRadius: 12, borderWidth: 1, borderColor: '#ffffff1f', backgroundColor: '#17255499', alignItems: 'center', justifyContent: 'center' },
  menuText: { color: '#fff', fontSize: 19 },
  workspace: { flex: 1, height: 48, borderRadius: 12, borderWidth: 1, borderColor: '#ffffff1f', backgroundColor: '#17255499', paddingHorizontal: 12, justifyContent: 'center' },
  workspaceName: { color: '#fff', fontWeight: '800' },
  workspaceMeta: { position: 'absolute', right: 12, color: '#ffffff99' },
  adminButton: { borderRadius: 10, backgroundColor: '#ffffff18', height: 48, justifyContent: 'center', paddingHorizontal: 10 },
  adminText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  filters: { marginHorizontal: 16, marginVertical: 8, height: 34, borderRadius: 9, backgroundColor: '#17255480', padding: 3, flexDirection: 'row' },
  taskSummary: { marginHorizontal: 16, marginTop: 2, marginBottom: 6, flexDirection: 'row', justifyContent: 'space-between' },
  createdCount: { color: '#bfdbfe', fontSize: 12, fontWeight: '800' },
  completedCount: { color: '#ddd6fe', fontSize: 12, fontWeight: '800' },
  filter: { flex: 1, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  filterActive: { backgroundColor: '#fff' },
  filterText: { color: '#ffffffb3', fontSize: 12, fontWeight: '800' },
  filterTextActive: { color: '#172554' },
  editorCard: { marginHorizontal: 16, marginBottom: 12, borderRadius: 16, backgroundColor: '#172554', borderWidth: 1, borderColor: '#ffffff12', padding: 14, gap: 8 },
  editorLabel: { color: '#fff', fontSize: 15, fontWeight: '800' },
  toolbar: { width: '100%', minHeight: 36, borderRadius: 8, backgroundColor: '#ffffff10', flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', paddingHorizontal: 4, paddingVertical: 4, gap: 4 },
  tool: { minWidth: 32, height: 28, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  toolText: { color: '#fff', fontSize: 12, fontWeight: '900' },
  boldTool: { fontWeight: '900' },
  italicTool: { fontStyle: 'italic' },
  input: { minHeight: 74, borderRadius: 10, borderWidth: 1, borderColor: '#2563eb', backgroundColor: '#172554', paddingHorizontal: 12, paddingTop: 10, color: '#fff', textAlignVertical: 'top' },
  addButton: { height: 44, borderRadius: 9, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6 },
  addText: { color: '#172554', fontSize: 14, fontWeight: '900' },
  list: { paddingHorizontal: 16, paddingBottom: 24 },
  task: { minHeight: 58, marginBottom: 8, borderRadius: 12, borderWidth: 1, borderColor: '#ffffff20', backgroundColor: '#172554aa', flexDirection: 'row', alignItems: 'flex-start', padding: 10 },
  taskDragging: { borderColor: '#93c5fd', backgroundColor: '#1d4ed8aa', transform: [{ scale: 1.02 }] },
  dragColumn: { width: 28, alignItems: 'center', marginRight: 4, marginTop: 2 },
  dragHandle: { color: '#ffffff70', fontSize: 18, height: 22 },
  moveButton: { width: 24, height: 20, alignItems: 'center', justifyContent: 'center' },
  moveText: { color: '#bfdbfe', fontSize: 8 },
  check: { width: 24, height: 24, borderRadius: 7, borderWidth: 2, borderColor: '#ffffff80', alignItems: 'center', justifyContent: 'center' },
  checkDone: { backgroundColor: '#22c55e', borderColor: '#22c55e' },
  checkText: { color: '#fff', fontWeight: '900' },
  taskContent: { flex: 1, marginHorizontal: 8 },
  taskText: { color: '#fff', fontSize: 15 },
  attachment: { marginTop: 8, width: '100%', height: 150, borderRadius: 10, overflow: 'hidden', backgroundColor: '#0f172a' },
  attachmentImage: { width: '100%', height: '100%', resizeMode: 'cover' },
  documentAttachment: { marginTop: 8, minHeight: 44, borderRadius: 9, borderWidth: 1, borderColor: '#ffffff20', backgroundColor: '#ffffff10', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, gap: 8 },
  documentIcon: { color: '#bfdbfe', fontSize: 18 },
  documentName: { flex: 1, color: '#fff', fontSize: 12, fontWeight: '700' },
  documentOpen: { color: '#93c5fd', fontSize: 11, fontWeight: '800' },
  taskActions: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  actionButton: { width: 30, height: 34, alignItems: 'center', justifyContent: 'center' },
  actionText: { color: '#fff', fontSize: 15, fontWeight: '900' },
  editArea: { flex: 1, marginHorizontal: 8 },
  editInput: { minHeight: 68, borderRadius: 8, borderWidth: 1, borderColor: '#ffffff30', backgroundColor: '#0f172acc', color: '#fff', padding: 8, textAlignVertical: 'top' },
  editToolbar: { flexDirection: 'row', justifyContent: 'flex-end', gap: 6, marginTop: 6 },
  editTool: { height: 34, borderRadius: 8, backgroundColor: '#ffffff12', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  editToolText: { color: '#fff', fontSize: 12 },
  saveButton: { height: 34, borderRadius: 8, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  saveText: { color: '#172554', fontSize: 12, fontWeight: '900' },
  taskDone: { textDecorationLine: 'line-through', color: '#ffffff99' },
  delete: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  deleteText: { color: '#fca5a5', fontSize: 24 },
  empty: { color: '#ffffff99', textAlign: 'center', marginTop: 30 },
  modalBackdrop: { ...StyleSheet.absoluteFill, backgroundColor: '#020617aa', alignItems: 'center', justifyContent: 'center', padding: 16 },
  modal: { width: '100%', maxWidth: 390, borderRadius: 18, backgroundColor: '#172554', borderWidth: 1, borderColor: '#ffffff1f', padding: 18 },
  modalTitle: { color: '#fff', fontSize: 20, fontWeight: '900', marginBottom: 12 },
  workspaceOption: { height: 44, borderRadius: 8, backgroundColor: '#ffffff10', justifyContent: 'center', paddingHorizontal: 12, marginBottom: 6 },
  workspaceOptionText: { color: '#fff', fontWeight: '700' },
  modalInput: { height: 46, borderRadius: 8, backgroundColor: '#fff', marginTop: 8, paddingHorizontal: 12, color: '#0f172a' },
  modalPrimary: { height: 46, borderRadius: 8, backgroundColor: '#fff', marginTop: 8, alignItems: 'center', justifyContent: 'center' },
  modalPrimaryText: { color: '#172554', fontWeight: '900' },
  modalClose: { height: 40, alignItems: 'center', justifyContent: 'center' },
  modalCloseText: { color: '#ffffff99' },
});
