import { Redirect, Tabs, useRouter, useSegments } from 'expo-router';
import { useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View, Image } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useApp } from '../../lib/app-context';
import { supabase } from '../../lib/supabase';

export default function AppLayout() {
  const { session, loading, workspaces, activeWorkspace, workspaceId, setWorkspaceId, refreshWorkspaces, sidebarOpen, openSidebar, closeSidebar, signOut, avatarUrl } = useApp();
  const [workspacePickerOpen, setWorkspacePickerOpen] = useState(false);
  const [creatingWorkspace, setCreatingWorkspace] = useState(false);
  const [newWorkspaceName, setNewWorkspaceName] = useState('');
  const router = useRouter();
  const segments = useSegments();
  const current = segments.at(-1);
  if (loading) return null;
  if (!session) return <Redirect href="/auth" />;

  const createWorkspace = async () => {
    const name = newWorkspaceName.trim();
    if (!name) return;
    const { data: workspace, error } = await supabase
      .from('workspaces')
      .insert({ name, owner_id: session.user.id })
      .select()
      .single();
    if (error) {
      Alert.alert('Não foi possível criar o workspace', error.message);
      return;
    }
    const { error: memberError } = await supabase.from('workspace_members').insert({
      workspace_id: workspace.id,
      user_id: session.user.id,
      email: session.user.email ?? '',
      role: 'owner',
      status: 'active',
    });
    if (memberError) {
      Alert.alert('Workspace criado, mas houve um erro no acesso', memberError.message);
      return;
    }
    setWorkspaceId(workspace.id);
    await refreshWorkspaces();
    setNewWorkspaceName('');
    setCreatingWorkspace(false);
    setWorkspacePickerOpen(false);
    closeSidebar();
  };

  return (
    <LinearGradient colors={['#2563eb', '#7c3aed']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ flex: 1 }}>
    {(current === 'tasks' || current === 'tickets' || current === 'pomodoro') && (
      <View style={drawerStyles.topHeader}>
        <Pressable onPress={() => { setWorkspacePickerOpen(false); openSidebar(); }} style={drawerStyles.menuButton}><Text style={drawerStyles.menuText}>☰</Text></Pressable>
        <View style={drawerStyles.topTabs}>
        {([
          ['tasks', 'Tarefas'],
          ['tickets', 'Chamados'],
          ['pomodoro', 'Pomodoro'],
        ] as const).map(([route, label]) => (
          <Pressable key={route} onPress={() => router.replace(`/(app)/${route}`)} style={[drawerStyles.topTab, current === route && drawerStyles.topTabActive]}>
            <Text style={[drawerStyles.topTabText, current === route && drawerStyles.topTabTextActive]}>{label}</Text>
          </Pressable>
        ))}
        </View>
      </View>
    )}
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: { display: 'none' },
      }}
    >
      <Tabs.Screen name="tasks" options={{ title: 'Tarefas', tabBarIcon: () => <Text style={{ color: '#60a5fa' }}>✓</Text> }} />
      <Tabs.Screen name="tickets" options={{ title: 'Chamados', tabBarIcon: () => <Text style={{ color: '#60a5fa' }}>≡</Text> }} />
      <Tabs.Screen name="pomodoro" options={{ title: 'Pomodoro', tabBarIcon: () => <Text style={{ color: '#60a5fa' }}>◷</Text> }} />
      <Tabs.Screen name="account" options={{ title: 'Conta', tabBarIcon: () => <Text style={{ color: '#60a5fa' }}>●</Text> }} />
      <Tabs.Screen name="admin" options={{ href: null }} />
    </Tabs>
    <Modal visible={sidebarOpen} transparent animationType="fade" onRequestClose={closeSidebar}>
      <Pressable style={drawerStyles.backdrop} onPress={closeSidebar}>
        <SafeAreaView style={drawerStyles.drawer} onStartShouldSetResponder={() => true}>
          <View style={drawerStyles.brandRow}>
            <Pressable onPress={closeSidebar} style={drawerStyles.collapse}><Text style={drawerStyles.collapseText}>☰</Text></Pressable>
            <Text style={drawerStyles.brand}>✅ TurboTask</Text>
          </View>

          <ScrollView style={{ flex: 1 }}>
            <Pressable onPress={() => setWorkspacePickerOpen((open) => !open)} style={drawerStyles.currentWorkspace}>
              <Text style={drawerStyles.workspaceIcon}>{activeWorkspace ? '▣' : '◉'}</Text>
              <View style={{ flex: 1 }}>
                <Text style={drawerStyles.workspaceName}>{activeWorkspace?.name ?? 'Pessoal'}</Text>
                <Text style={drawerStyles.workspaceMeta}>{activeWorkspace ? 'Workspace da empresa' : 'Workspace pessoal'}</Text>
              </View>
              <Text style={drawerStyles.workspaceChevron}>{workspacePickerOpen ? '⌃' : '⌄'}</Text>
            </Pressable>
            {workspacePickerOpen && (
              <View style={drawerStyles.workspaceDropdown}>
                <Pressable onPress={() => { setWorkspaceId(null); setWorkspacePickerOpen(false); closeSidebar(); router.replace('/(app)/tasks'); }} style={[drawerStyles.workspaceOption, !workspaceId && drawerStyles.workspaceOptionActive]}>
                  <Text style={drawerStyles.workspaceOptionIcon}>◉</Text>
                  <Text style={drawerStyles.workspaceOptionText}>Pessoal</Text>
                </Pressable>
                {workspaces.map((workspace) => (
                  <Pressable key={workspace.id} onPress={() => { setWorkspaceId(workspace.id); setWorkspacePickerOpen(false); closeSidebar(); router.replace('/(app)/tasks'); }} style={[drawerStyles.workspaceOption, workspaceId === workspace.id && drawerStyles.workspaceOptionActive]}>
                    <Text style={drawerStyles.workspaceOptionIcon}>▣</Text>
                    <Text style={drawerStyles.workspaceOptionText}>{workspace.name}</Text>
                  </Pressable>
                ))}
                {creatingWorkspace ? (
                  <View style={drawerStyles.createWorkspaceRow}>
                    <TextInput
                      value={newWorkspaceName}
                      onChangeText={setNewWorkspaceName}
                      placeholder="Nome do workspace"
                      placeholderTextColor="#94a3b8"
                      style={drawerStyles.createWorkspaceInput}
                      autoFocus
                    />
                    <Pressable onPress={() => void createWorkspace()} style={drawerStyles.createWorkspaceConfirm}>
                      <Text style={drawerStyles.createWorkspaceConfirmText}>Criar</Text>
                    </Pressable>
                  </View>
                ) : (
                  <Pressable onPress={() => setCreatingWorkspace(true)} style={drawerStyles.createWorkspaceButton}>
                    <Text style={drawerStyles.createWorkspacePlus}>＋</Text>
                    <Text style={drawerStyles.createWorkspaceText}>Criar workspace</Text>
                  </Pressable>
                )}
              </View>
            )}

            {activeWorkspace && (
              <View style={drawerStyles.adminSection}>
                <Text style={drawerStyles.sectionLabel}>ADMINISTRAÇÃO</Text>
                <Pressable onPress={() => { closeSidebar(); router.push('/(app)/admin'); }} style={drawerStyles.adminButton}>
                  <Text style={drawerStyles.adminIcon}>◆</Text>
                  <Text style={drawerStyles.adminText}>Painel administrativo</Text>
                </Pressable>
              </View>
            )}
          </ScrollView>

          <Pressable onPress={() => { closeSidebar(); router.push('/(app)/account'); }} style={drawerStyles.profile}>
            <View style={drawerStyles.avatar}>{avatarUrl ? <Image source={{ uri: avatarUrl }} style={drawerStyles.avatarImage} /> : <Text style={drawerStyles.avatarText}>{(session.user.email ?? 'U').slice(0, 1).toUpperCase()}</Text>}</View>
            <View style={{ flex: 1 }}>
              <Text numberOfLines={1} style={drawerStyles.email}>{session.user.email}</Text>
              <Text style={drawerStyles.accountMeta}>Conta ativa</Text>
            </View>
            <Pressable onPress={signOut} style={drawerStyles.signOut}><Text style={drawerStyles.signOutText}>Sair</Text></Pressable>
          </Pressable>
        </SafeAreaView>
      </Pressable>
    </Modal>
    </LinearGradient>
  );
}

const drawerStyles = StyleSheet.create({
  topHeader: { height: 52, marginHorizontal: 16, marginTop: 32, flexDirection: 'row', alignItems: 'center', gap: 8 },
  menuButton: { width: 44, height: 44, borderRadius: 10, borderWidth: 1, borderColor: '#ffffff1f', backgroundColor: '#17255499', alignItems: 'center', justifyContent: 'center' },
  menuText: { color: '#fff', fontSize: 18 },
  topTabs: { flex: 1, height: 44, borderRadius: 10, backgroundColor: '#17255480', padding: 3, flexDirection: 'row' },
  topTab: { flex: 1, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  topTabActive: { backgroundColor: '#fff', shadowColor: '#020617', shadowOpacity: 0.2, shadowRadius: 4, elevation: 3 },
  topTabText: { color: '#ffffffb3', fontSize: 12, fontWeight: '900' },
  topTabTextActive: { color: '#172554' },
  backdrop: { flex: 1, backgroundColor: '#02061799', flexDirection: 'row' },
  drawer: { width: '82%', maxWidth: 300, height: '100%', backgroundColor: '#172554', paddingHorizontal: 12, paddingBottom: 10 },
  brandRow: { height: 70, flexDirection: 'row', alignItems: 'center', gap: 8 },
  collapse: { width: 38, height: 38, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  collapseText: { color: '#fff', fontSize: 19 },
  brand: { color: '#fff', fontSize: 20, fontWeight: '900', fontStyle: 'italic' },
  currentWorkspace: { minHeight: 58, borderRadius: 12, flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 6, paddingHorizontal: 10, borderWidth: 1, borderColor: '#ffffff12', backgroundColor: '#ffffff08' },
  workspaceChevron: { color: '#ffffff99', fontSize: 14 },
  workspaceDropdown: { borderRadius: 10, borderWidth: 1, borderColor: '#ffffff12', backgroundColor: '#0f172acc', padding: 4, marginBottom: 8 },
  workspaceOption: { height: 42, borderRadius: 8, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 8 },
  workspaceOptionActive: { backgroundColor: '#ffffff18' },
  workspaceOptionIcon: { color: '#bfdbfe', fontSize: 15 },
  workspaceOptionText: { color: '#fff', fontSize: 13, fontWeight: '700' },
  createWorkspaceButton: { height: 42, borderTopWidth: 1, borderTopColor: '#ffffff14', flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 8, marginTop: 4 },
  createWorkspacePlus: { color: '#93c5fd', fontSize: 18, fontWeight: '900' },
  createWorkspaceText: { color: '#bfdbfe', fontSize: 13, fontWeight: '800' },
  createWorkspaceRow: { flexDirection: 'row', gap: 6, paddingHorizontal: 4, paddingTop: 6 },
  createWorkspaceInput: { flex: 1, height: 40, borderRadius: 8, backgroundColor: '#fff', color: '#0f172a', paddingHorizontal: 10 },
  createWorkspaceConfirm: { height: 40, borderRadius: 8, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  createWorkspaceConfirmText: { color: '#172554', fontSize: 12, fontWeight: '900' },
  workspace: { minHeight: 58, borderRadius: 12, flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 6, paddingHorizontal: 10, borderWidth: 1, borderColor: '#ffffff12', backgroundColor: '#ffffff08' },
  workspaceActive: { backgroundColor: '#ffffff18' },
  workspaceIcon: { width: 36, height: 36, borderRadius: 9, backgroundColor: '#ffffff12', color: '#fff', textAlign: 'center', textAlignVertical: 'center' },
  workspaceName: { color: '#fff', fontSize: 14, fontWeight: '800' },
  workspaceMeta: { color: '#ffffff70', fontSize: 11, marginTop: 2 },
  adminSection: { marginTop: 16 },
  sectionLabel: { color: '#ffffff70', fontSize: 10, fontWeight: '900', letterSpacing: 1, marginHorizontal: 8, marginBottom: 8 },
  adminButton: { height: 48, borderRadius: 10, backgroundColor: '#ffffff10', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, gap: 9 },
  adminIcon: { color: '#fff' },
  adminText: { color: '#fff', fontSize: 13, fontWeight: '800' },
  profile: { minHeight: 64, borderRadius: 12, borderWidth: 1, borderColor: '#ffffff12', backgroundColor: '#ffffff08', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, gap: 8 },
  avatar: { width: 38, height: 38, borderRadius: 19, backgroundColor: '#2563eb', alignItems: 'center', justifyContent: 'center' },
  avatarImage: { width: 38, height: 38, borderRadius: 19 },
  avatarText: { color: '#fff', fontWeight: '900' },
  email: { color: '#fff', fontSize: 12, fontWeight: '700', maxWidth: 150 },
  accountMeta: { color: '#ffffff70', fontSize: 10, marginTop: 2 },
  signOut: { height: 32, borderRadius: 8, backgroundColor: '#7f1d1d', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  signOutText: { color: '#fecaca', fontSize: 10, fontWeight: '800' },
});
