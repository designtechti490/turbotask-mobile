import { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { supabase } from '../../lib/supabase';
import { useApp } from '../../lib/app-context';

type Member = { workspace_id: string; user_id: string | null; email: string; role: 'owner' | 'admin' | 'member'; status: 'active' | 'invited' };

export default function AdminScreen() {
  const { activeWorkspace, workspaceId } = useApp();
  const [members, setMembers] = useState<Member[]>([]);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'admin' | 'member'>('member');

  const load = async () => {
    if (!workspaceId) return;
    const { data, error } = await supabase.from('workspace_members').select('*').eq('workspace_id', workspaceId).order('created_at');
    if (error) Alert.alert('Erro ao buscar membros', error.message);
    else setMembers((data ?? []) as Member[]);
  };

  useEffect(() => { queueMicrotask(() => { void load(); }); }, [workspaceId]);

  const invite = async () => {
    if (!workspaceId || !email.trim()) return;
    const normalized = email.trim().toLowerCase();
    const { error } = await supabase.from('workspace_members').insert({ workspace_id: workspaceId, email: normalized, role, status: 'invited' });
    if (error) Alert.alert('Erro ao convidar membro', error.message);
    else { setEmail(''); await load(); }
  };

  if (!activeWorkspace) return <View style={styles.page}><SafeAreaView style={styles.safe}><Text style={styles.empty}>Selecione um workspace para administrar.</Text></SafeAreaView></View>;

  return (
    <View style={styles.page}>
      <SafeAreaView style={styles.safe}>
        <ScrollView contentContainerStyle={styles.content}>
          <Text style={styles.title}>Painel administrativo</Text>
          <Text style={styles.subtitle}>Gerencie membros e permissões de {activeWorkspace.name}.</Text>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Membros</Text>
            <Text style={styles.count}>{members.length} membros</Text>
            <TextInput value={email} onChangeText={setEmail} placeholder="email@empresa.com" placeholderTextColor="#94a3b8" autoCapitalize="none" keyboardType="email-address" style={styles.input} />
            <View style={styles.roleRow}>
              {(['member', 'admin'] as const).map((item) => (
                <Pressable key={item} onPress={() => setRole(item)} style={[styles.role, role === item && styles.roleActive]}>
                  <Text style={[styles.roleText, role === item && styles.roleTextActive]}>{item === 'admin' ? 'Admin' : 'Membro'}</Text>
                </Pressable>
              ))}
            </View>
            <Pressable onPress={invite} style={styles.primary}><Text style={styles.primaryText}>Convidar</Text></Pressable>
            <View style={styles.members}>
              {members.map((member) => (
                <View key={`${member.workspace_id}-${member.email}`} style={styles.member}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.memberEmail}>{member.email}</Text>
                    <Text style={styles.memberStatus}>{member.status === 'invited' ? 'Convidado' : 'Ativo'}</Text>
                  </View>
                  <Text style={styles.memberRole}>{member.role}</Text>
                </View>
              ))}
            </View>
          </View>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#2563eb' },
  safe: { flex: 1 },
  content: { padding: 16 },
  title: { color: '#fff', fontSize: 24, fontWeight: '900' },
  subtitle: { color: '#ffffffa6', marginTop: 4, marginBottom: 16 },
  card: { borderRadius: 16, borderWidth: 1, borderColor: '#ffffff1f', backgroundColor: '#172554b3', padding: 16 },
  cardTitle: { color: '#fff', fontSize: 18, fontWeight: '800' },
  count: { color: '#ffffff99', fontSize: 12, marginBottom: 14 },
  input: { height: 46, borderRadius: 9, backgroundColor: '#ffffff0d', borderWidth: 1, borderColor: '#ffffff1f', color: '#fff', paddingHorizontal: 12 },
  roleRow: { flexDirection: 'row', gap: 8, marginTop: 8 },
  role: { flex: 1, height: 40, borderRadius: 8, backgroundColor: '#ffffff10', alignItems: 'center', justifyContent: 'center' },
  roleActive: { backgroundColor: '#fff' },
  roleText: { color: '#ffffffb3', fontWeight: '700' },
  roleTextActive: { color: '#172554' },
  primary: { height: 46, borderRadius: 9, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  primaryText: { color: '#172554', fontWeight: '900' },
  members: { marginTop: 14 },
  member: { minHeight: 54, borderBottomWidth: 1, borderBottomColor: '#ffffff14', flexDirection: 'row', alignItems: 'center' },
  memberEmail: { color: '#fff', fontWeight: '700' },
  memberStatus: { color: '#ffffff70', fontSize: 11, marginTop: 2 },
  memberRole: { color: '#fff', backgroundColor: '#ffffff12', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5, fontSize: 10, textTransform: 'uppercase', fontWeight: '900' },
  empty: { color: '#fff', textAlign: 'center', marginTop: 40 },
});
