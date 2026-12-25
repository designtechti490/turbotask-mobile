import { useEffect, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { setAudioModeAsync, useAudioPlayer } from 'expo-audio';
import Svg, { Defs, Ellipse, G, Path, RadialGradient, Stop } from 'react-native-svg';
import { Pause, Play, RotateCcw, Timer } from 'lucide-react-native';

export default function PomodoroScreen() {
  const restorePomodoro = () => {
    try {
      const saved = JSON.parse(localStorage.getItem('turbotask-pomodoro') ?? 'null');
      if (!saved) return null;
      return saved as {
        mode: 'focus' | 'break';
        running: boolean;
        secondsLeft: number;
        completedCycles: number;
        endAt: number | null;
      };
    } catch {
      return null;
    }
  };

  const savedPomodoro = restorePomodoro();
  const [mode, setMode] = useState<'focus' | 'break'>(savedPomodoro?.mode ?? 'focus');
  const [running, setRunning] = useState(savedPomodoro?.running ?? false);
  const [secondsLeft, setSecondsLeft] = useState(savedPomodoro?.secondsLeft ?? 25 * 60);
  const [completedCycles, setCompletedCycles] = useState(savedPomodoro?.completedCycles ?? 0);
  const endAtRef = useRef<number | null>(savedPomodoro?.endAt ?? null);
  const tickPlayer = useAudioPlayer(require('../../../assets/sounds/tick.wav'));
  const alarmPlayer = useAudioPlayer(require('../../../assets/sounds/alarm.wav'));

  useEffect(() => {
    tickPlayer.loop = true;
    alarmPlayer.loop = false;
    void setAudioModeAsync({
      playsInSilentMode: true,
      shouldPlayInBackground: true,
      interruptionMode: 'doNotMix',
      allowsRecording: false,
    });
    void tickPlayer.setActiveForLockScreen(true, {
      title: 'TurboTask Pomodoro',
      artist: mode === 'focus' ? 'Modo foco' : 'Modo pausa',
    });
    return () => {
      tickPlayer.pause();
      alarmPlayer.pause();
      tickPlayer.setActiveForLockScreen(false);
    };
  }, []);

  const playTick = () => {
    if (tickPlayer.playing !== true) tickPlayer.play();
  };

  const playAlarm = () => {
    tickPlayer.pause();
    void alarmPlayer.seekTo(0).then(() => alarmPlayer.play());
  };

  const persistPomodoro = (
    nextRunning: boolean,
    nextMode: 'focus' | 'break',
    nextSeconds: number,
    nextCycles: number,
    endAt: number | null,
  ) => {
    localStorage.setItem('turbotask-pomodoro', JSON.stringify({
      mode: nextMode,
      running: nextRunning,
      secondsLeft: nextSeconds,
      completedCycles: nextCycles,
      endAt,
    }));
  };

  useEffect(() => {
    if (running && endAtRef.current) {
      const remaining = Math.max(0, Math.ceil((endAtRef.current - Date.now()) / 1000));
      setSecondsLeft(remaining);
    }
  }, []);

  useEffect(() => {
    if (!running) return;

    const syncTimer = () => {
      if (!endAtRef.current) return;
      const remaining = Math.max(0, Math.ceil((endAtRef.current - Date.now()) / 1000));

      if (remaining <= 0) {
        if (mode === 'focus') {
          const nextCycles = Math.min(completedCycles + 1, 4);
          const nextMode: 'focus' | 'break' = 'break';
          const nextSeconds = 5 * 60;
          setCompletedCycles(nextCycles);
          setMode(nextMode);
          setSecondsLeft(nextSeconds);
          endAtRef.current = Date.now() + nextSeconds * 1000;
          persistPomodoro(true, nextMode, nextSeconds, nextCycles, endAtRef.current);
          void alarmPlayer.seekTo(0).then(() => alarmPlayer.play());
          setTimeout(playTick, 2100);
        } else {
          const nextMode: 'focus' | 'break' = 'focus';
          const nextSeconds = 25 * 60;
          setMode(nextMode);
          setSecondsLeft(nextSeconds);
          endAtRef.current = Date.now() + nextSeconds * 1000;
          persistPomodoro(true, nextMode, nextSeconds, completedCycles, endAtRef.current);
          void alarmPlayer.seekTo(0).then(() => alarmPlayer.play());
          setTimeout(playTick, 2100);
        }
        return;
      }

      setSecondsLeft((previous) => {
        return previous !== remaining ? remaining : previous;
      });
    };

    syncTimer();
    const timer = setInterval(syncTimer, 1000);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        syncTimer();
        playTick();
      } else if (state === 'background') {
        playTick();
      }
    });

    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, [running, mode, completedCycles]);

  const reset = () => {
    setRunning(false);
    setMode('focus');
    setSecondsLeft(25 * 60);
    setCompletedCycles(0);
    endAtRef.current = null;
    persistPomodoro(false, 'focus', 25 * 60, 0, null);
    tickPlayer.pause();
    alarmPlayer.pause();
  };

  const time = `${Math.floor(secondsLeft / 60).toString().padStart(2, '0')}:${(secondsLeft % 60).toString().padStart(2, '0')}`;
  const focusTotal = 25 * 60;
  const focusProgress = mode === 'focus' ? 1 - secondsLeft / focusTotal : 0;

  return (
    <LinearGradient colors={['#2563eb', '#7c3aed']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.page}>
      <SafeAreaView style={styles.safe}>

        <View style={styles.card}>
          <View style={styles.modeBadge}>
            <Timer size={14} color="#ffffffcc" />
            <Text style={styles.modeText}>{mode === 'focus' ? 'Modo foco' : 'Modo pausa'}</Text>
          </View>

          <Svg width={210} height={210} viewBox="-95 -100 190 195">
            <Defs>
              <RadialGradient id="skin" cx="35%" cy="28%" rx="72%" ry="72%">
                <Stop offset="0%" stopColor="#ff7868" />
                <Stop offset="55%" stopColor="#e52a34" />
                <Stop offset="100%" stopColor="#831218" />
              </RadialGradient>
              <RadialGradient id="pulp" cx="50%" cy="50%" rx="65%" ry="65%">
                <Stop offset="0%" stopColor="#fb7185" stopOpacity="0.55" />
                <Stop offset="100%" stopColor="#4c0519" stopOpacity="0.85" />
              </RadialGradient>
            </Defs>

            <Path d="M -3 -54 C -4 -66 -1 -74 3 -77 C 6 -73 5 -64 4 -54 Z" fill="#3f6212" />

            {[-72, -36, 0, 36, 72].map((angle, index) => (
              <G key={angle} transform={`translate(0,-52) rotate(${angle}) scale(${index < completedCycles ? 1.08 : 0.9})`}>
                <Path d="M 0 0 C -8 -10 -11 -24 0 -38 C 11 -24 8 -10 0 0 Z" fill={index < completedCycles ? '#22c55e' : '#166534'} stroke="#052e16" strokeWidth="1.2" opacity={index < completedCycles ? 1 : 0.55} />
                <Path d="M 0 -4 L 0 -30" stroke={index < completedCycles ? '#bbf7d0' : '#4ade80'} strokeWidth="1.1" opacity={index < completedCycles ? 0.8 : 0.3} />
              </G>
            ))}

            {[
              { path: 'M 0 0 L 0 -54 C -24 -58 -56 -46 -62 -16 C -65 -4 -60 0 -54 0 Z', tx: -4.5, ty: -3.5 },
              { path: 'M 0 0 L 54 0 C 60 0 65 -4 62 -16 C 56 -46 24 -58 0 -54 Z', tx: 4.5, ty: -3.5 },
              { path: 'M 0 0 L 62 0 C 64 34 40 62 0 64 Z', tx: 4.5, ty: 4.5 },
              { path: 'M 0 0 L 0 64 C -40 62 -64 34 -62 0 Z', tx: -4.5, ty: 4.5 },
            ].map((slice, index) => {
              const remaining = index < completedCycles
                ? 0
                : index > completedCycles
                  ? 1
                  : mode === 'focus'
                    ? 1 - focusProgress
                    : 1;
              const active = mode === 'focus' && remaining > 0 && remaining < 1;
              return (
                <G key={index} transform={`translate(${slice.tx},${slice.ty})`}>
                  <Path d={slice.path} fill="url(#pulp)" stroke="#991b1b" strokeWidth="1.2" />
                  <G opacity={0.25 + remaining * 0.75}>
                    <Path d={slice.path} fill={active ? '#f97316' : 'url(#skin)'} stroke="#7f1d1d" strokeWidth="1.2" />
                    {remaining > 0.12 && (
                      <Ellipse
                        cx={index === 0 ? -28 : index === 1 ? 28 : index === 2 ? 26 : -26}
                        cy={index === 0 || index === 1 ? -22 : 24}
                        rx="11"
                        ry="6.5"
                        fill="#fecdd3"
                        opacity="0.55"
                        transform={`rotate(${index === 0 ? -35 : index === 1 ? 35 : index === 2 ? 135 : -135} ${index === 0 ? -28 : index === 1 ? 28 : index === 2 ? 26 : -26} ${index === 0 || index === 1 ? -22 : 24})`}
                      />
                    )}
                  </G>
                </G>
              );
            })}
          </Svg>

          <Text style={styles.time}>{time}</Text>
          <Text style={styles.description}>{mode === 'focus' ? 'Concentre-se em uma tarefa por vez.' : 'Descanse antes do próximo ciclo.'}</Text>

          <View style={styles.cycles}>
            {[0, 1, 2, 3].map((cycle) => (
              <View key={cycle} style={[styles.cycle, cycle < completedCycles && styles.cycleDone]} />
            ))}
          </View>

          <View style={styles.actions}>
            <Pressable
              onPress={() => {
                if (running) {
                  const remaining = endAtRef.current
                    ? Math.max(0, Math.ceil((endAtRef.current - Date.now()) / 1000))
                    : secondsLeft;
                  setRunning(false);
                  setSecondsLeft(remaining);
                  endAtRef.current = null;
                  persistPomodoro(false, mode, remaining, completedCycles, null);
                  tickPlayer.pause();
                  alarmPlayer.pause();
                  return;
                }

                const endAt = Date.now() + secondsLeft * 1000;
                endAtRef.current = endAt;
                setRunning(true);
                persistPomodoro(true, mode, secondsLeft, completedCycles, endAt);
                playTick();
              }}
              style={styles.primary}
            >
              {running
                ? <Pause size={18} color="#172554" />
                : <Play size={18} color="#172554" />}
              <Text style={styles.primaryText}>{running ? 'Pausar' : 'Iniciar'}</Text>
            </Pressable>
            <Pressable onPress={reset} style={styles.reset}><RotateCcw size={20} color="#fff" /></Pressable>
          </View>
        </View>
      </SafeAreaView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#2563eb' },
  safe: { flex: 1, paddingHorizontal: 16, paddingBottom: 16 },
  header: { height: 52, flexDirection: 'row', alignItems: 'center', gap: 10 },
  menuButton: { width: 44, height: 44, borderRadius: 12, borderWidth: 1, borderColor: '#ffffff1f', backgroundColor: '#17255499', alignItems: 'center', justifyContent: 'center' },
  menuText: { color: '#fff', fontSize: 18 },
  headerTitle: { color: '#fff', fontSize: 20, fontWeight: '900' },
  card: { flex: 1, maxHeight: 570, alignSelf: 'center', width: '100%', maxWidth: 420, marginTop: 8, borderRadius: 24, borderWidth: 1, borderColor: '#ffffff1f', backgroundColor: '#17255499', alignItems: 'center', padding: 18 },
  modeBadge: { height: 28, borderRadius: 999, backgroundColor: '#ffffff18', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12, flexDirection: 'row', gap: 6 },
  modeText: { color: '#ffffffcc', fontSize: 11, fontWeight: '900', textTransform: 'uppercase' },
  tomato: { width: 210, height: 210, borderRadius: 105, marginTop: 18, backgroundColor: '#991b1b', alignItems: 'center', justifyContent: 'center', borderWidth: 4, borderColor: '#7f1d1d', overflow: 'hidden' },
  tomatoSlice: { position: 'absolute', width: 101, height: 101, borderWidth: 1, borderColor: '#7f1d1d' },
  sliceTopLeft: { left: 4, top: 4, borderBottomRightRadius: 12, borderTopLeftRadius: 96 },
  sliceTopRight: { right: 4, top: 4, borderBottomLeftRadius: 12, borderTopRightRadius: 96 },
  sliceBottomRight: { right: 4, bottom: 4, borderTopLeftRadius: 12, borderBottomRightRadius: 96 },
  sliceBottomLeft: { left: 4, bottom: 4, borderTopRightRadius: 12, borderBottomLeftRadius: 96 },
  tomatoInner: { width: 150, height: 150, borderRadius: 75, backgroundColor: '#17255455', alignItems: 'center', justifyContent: 'center', zIndex: 5 },
  seedChamber: { position: 'absolute', width: 38, height: 22, borderRadius: 19, backgroundColor: '#fecdd3', opacity: 0.45, left: 28, top: 28, transform: [{ rotate: '-35deg' }] },
  percent: { color: '#fff', fontSize: 28, fontWeight: '900' },
  leaves: { position: 'absolute', top: -20, zIndex: 2, width: 100, height: 40 },
  leaf: { position: 'absolute', width: 35, height: 25, backgroundColor: '#22c55e', borderRadius: 20 },
  leafLeft: { left: 18, transform: [{ rotate: '28deg' }] },
  leafRight: { right: 18, transform: [{ rotate: '-28deg' }] },
  leafTop: { left: 32, top: -12, transform: [{ rotate: '90deg' }] },
  time: { color: '#fff', fontSize: 58, lineHeight: 64, fontWeight: '900', fontVariant: ['tabular-nums'], marginTop: 16 },
  description: { color: '#ffffff99', fontSize: 13, marginTop: 3 },
  cycles: { flexDirection: 'row', gap: 8, marginTop: 14 },
  cycle: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#ffffff30' },
  cycleDone: { backgroundColor: '#86efac' },
  actions: { flexDirection: 'row', gap: 10, marginTop: 18 },
  primary: { height: 48, borderRadius: 12, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 22, flexDirection: 'row', gap: 8 },
  primaryText: { color: '#172554', fontWeight: '900' },
  reset: { width: 48, height: 48, borderRadius: 12, borderWidth: 1, borderColor: '#ffffff25', backgroundColor: '#ffffff12', alignItems: 'center', justifyContent: 'center' },
  resetText: { color: '#fff', fontSize: 22 },
});
