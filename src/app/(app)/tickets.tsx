import { useEffect, useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { supabase } from '../../lib/supabase';
import { useApp } from '../../lib/app-context';

type Ticket = { id: string; title: string; sector: string; description: string; priority: string; status: 'aberto' | 'em_atendimento' | 'concluido'; created_at: string };

export default function TicketsScreen() {
  const { session, workspaceId } = useApp();
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [sector, setSector] = useState('administrativo');
  const [priority, setPriority] = useState('baixa');
  const isIT = session?.user.app_metadata.role === 'it';

  const load = async () => {
    if (!session) return;
    let query = supabase.from('tickets').select('*');
    query = workspaceId ? query.eq('workspace_id', workspaceId) : query.is('workspace_id', null);
    if (!isIT) query = query.eq('user_id', session.user.id);
    const { data, error } = await query.order('created_at', { ascending: false });
    if (error) Alert.alert('Erro ao buscar chamados', error.message);
    else setTickets((data ?? []) as Ticket[]);
  };

  useEffect(() => { queueMicrotask(() => { void load(); }); }, [session?.user.id, workspaceId]);

  const create = async () => {
    if (!title.trim() || !description.trim() || !session) return;
    const { data, error } = await supabase.from('tickets').insert({
      user_id: session.user.id, title: title.trim(), description: description.trim(), sector, priority, status: 'aberto', workspace_id: workspaceId,
    }).select().single();
    if (error) Alert.alert('Erro ao criar chamado', error.message);
    else { setTickets((current) => [data as Ticket, ...current]); setTitle(''); setDescription(''); }
  };

  const updateStatus = async (ticket: Ticket) => {
    if (!isIT) return;
    const next = ticket.status === 'aberto' ? 'em_atendimento' : ticket.status === 'em_atendimento' ? 'concluido' : 'aberto';
    const { error } = await supabase.from('tickets').update({ status: next }).eq('id', ticket.id);
    if (error) Alert.alert('Erro ao atualizar chamado', error.message);
    else setTickets((current) => current.map((item) => item.id === ticket.id ? { ...item, status: next } : item));
  };

  const remove = async (ticket: Ticket) => {
    const { error } = await supabase.from('tickets').delete().eq('id', ticket.id);
    if (error) Alert.alert('Erro ao excluir chamado', error.message);
    else setTickets((current) => current.filter((item) => item.id !== ticket.id));
  };

  return (
    <LinearGradient colors={['#2563eb', '#7c3aed']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.page}>
      <SafeAreaView style={styles.safe}>
        <FlatList
          data={tickets}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          ListHeaderComponent={
            <View style={styles.form}>
              <Text style={styles.title}>Chamados</Text>
              <TextInput value={title} onChangeText={setTitle} placeholder="Título" placeholderTextColor="#94a3b8" style={styles.input} />
              <TextInput value={description} onChangeText={setDescription} placeholder="Descreva o problema" placeholderTextColor="#94a3b8" multiline style={[styles.input, styles.textarea]} />
              <View style={styles.selectRow}>
                {['rh', 'administrativo', 'manutencao', 'diretoria', 'recepcao'].map((item) => (
                  <Pressable key={item} onPress={() => setSector(item)} style={[styles.chip, sector === item && styles.chipActive]}><Text style={[styles.chipText, sector === item && styles.chipTextActive]}>{item}</Text></Pressable>
                ))}
              </View>
              <View style={styles.selectRow}>
                {['baixa', 'media', 'alta'].map((item) => (
                  <Pressable key={item} onPress={() => setPriority(item)} style={[styles.chip, priority === item && styles.chipActive]}><Text style={[styles.chipText, priority === item && styles.chipTextActive]}>{item}</Text></Pressable>
                ))}
              </View>
              <Pressable onPress={create} style={styles.primary}><Text style={styles.primaryText}>Abrir chamado</Text></Pressable>
            </View>
          }
          renderItem={({ item }) => (
            <View style={styles.ticket}>
              <View style={styles.ticketTop}>
                <Text style={styles.ticketTitle}>{item.title}</Text>
                <Text style={styles.priority}>{item.priority}</Text>
              </View>
              <Text style={styles.ticketDescription}>{item.description}</Text>
              <View style={styles.ticketBottom}>
                <Text style={styles.status}>{item.status.replace('_', ' ')}</Text>
                {isIT && <Pressable onPress={() => void updateStatus(item)}><Text style={styles.action}>Alterar status</Text></Pressable>}
                <Pressable onPress={() => void remove(item)}><Text style={styles.delete}>Excluir</Text></Pressable>
              </View>
            </View>
          )}
          ListEmptyComponent={<Text style={styles.empty}>Nenhum chamado encontrado.</Text>}
        />
      </SafeAreaView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#2563eb' },
  safe: { flex: 1 },
  header: { height: 52, marginHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 10 },
  menuButton: { width: 44, height: 44, borderRadius: 12, borderWidth: 1, borderColor: '#ffffff1f', backgroundColor: '#17255499', alignItems: 'center', justifyContent: 'center' },
  menuText: { color: '#fff', fontSize: 18 },
  headerTitle: { color: '#fff', fontSize: 18, fontWeight: '900', fontStyle: 'italic' },
  list: { padding: 16, paddingBottom: 30 },
  form: { borderRadius: 16, borderWidth: 1, borderColor: '#ffffff1f', backgroundColor: '#172554b3', padding: 16, marginBottom: 16, gap: 8 },
  title: { color: '#fff', fontSize: 24, fontWeight: '900', marginBottom: 4 },
  input: { minHeight: 46, borderRadius: 9, backgroundColor: '#ffffff0d', borderWidth: 1, borderColor: '#ffffff1f', color: '#fff', paddingHorizontal: 12 },
  textarea: { minHeight: 88, textAlignVertical: 'top', paddingTop: 12 },
  selectRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { borderRadius: 999, backgroundColor: '#ffffff12', paddingHorizontal: 10, height: 32, justifyContent: 'center' },
  chipActive: { backgroundColor: '#fff' },
  chipText: { color: '#ffffffb3', fontSize: 11, textTransform: 'capitalize' },
  chipTextActive: { color: '#172554', fontWeight: '900' },
  primary: { height: 46, borderRadius: 9, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  primaryText: { color: '#172554', fontWeight: '900' },
  ticket: { borderRadius: 14, borderWidth: 1, borderColor: '#ffffff1f', backgroundColor: '#172554b3', padding: 14, marginBottom: 10 },
  ticketTop: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  ticketTitle: { flex: 1, color: '#fff', fontSize: 16, fontWeight: '800' },
  priority: { color: '#93c5fd', textTransform: 'uppercase', fontSize: 11, fontWeight: '900' },
  ticketDescription: { color: '#ffffffa6', marginTop: 8, lineHeight: 20 },
  ticketBottom: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 12 },
  status: { flex: 1, color: '#bfdbfe', fontSize: 12, textTransform: 'capitalize' },
  action: { color: '#86efac', fontSize: 12, fontWeight: '700' },
  delete: { color: '#fca5a5', fontSize: 12, fontWeight: '700' },
  empty: { color: '#ffffff99', textAlign: 'center', marginTop: 20 },
});
