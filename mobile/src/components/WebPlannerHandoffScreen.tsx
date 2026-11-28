import React from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable } from 'react-native';
import { useRouter } from 'expo-router';
import { useMobileMatchday } from '../context/MobileMatchdayContext';
import { MobileHeaderBar } from './MobileHeaderBar';

interface WebPlannerHandoffScreenProps {
  icon: string;
  title: string;
  description: string;
  bullets: string[];
  webPath?: string;
}

export const WebPlannerHandoffScreen: React.FC<WebPlannerHandoffScreenProps> = ({
  icon,
  title,
  description,
  bullets,
  webPath,
}) => {
  const router = useRouter();
  const { openWebPlanner, refreshAllData, loading, sunlightMode } = useMobileMatchday();

  return (
    <ScrollView
      style={[styles.container, sunlightMode && styles.containerSunlight]}
      contentContainerStyle={styles.content}
    >
      <MobileHeaderBar />

      <View style={styles.card}>
        <Text style={styles.icon}>{icon}</Text>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.description}>{description}</Text>

        <View style={styles.bulletList}>
          {bullets.map((bullet, idx) => (
            <Text key={idx} style={styles.bulletItem}>
              • {bullet}
            </Text>
          ))}
        </View>

        <Pressable
          style={styles.primaryBtn}
          onPress={() => openWebPlanner(webPath)}
        >
          <Text style={styles.primaryBtnText}>🌐 Open in SubShuffle Web Planner</Text>
        </Pressable>

        <Pressable
          style={styles.secondaryBtn}
          disabled={loading}
          onPress={() => refreshAllData()}
        >
          <Text style={styles.secondaryBtnText}>
            {loading ? 'Syncing...' : '↻ Sync Latest Plan to Mobile'}
          </Text>
        </Pressable>

        <Pressable
          style={styles.backBtn}
          onPress={() => router.replace('/(tabs)')}
        >
          <Text style={styles.backBtnText}>⏱️ Return to Live Match Console</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#020617',
  },
  containerSunlight: {
    backgroundColor: '#000000',
  },
  content: {
    padding: 12,
    paddingTop: 46,
    paddingBottom: 32,
  },
  card: {
    backgroundColor: '#0f172a',
    borderRadius: 18,
    padding: 20,
    borderWidth: 1,
    borderColor: '#1e293b',
  },
  icon: {
    fontSize: 36,
    marginBottom: 8,
  },
  title: {
    color: '#f8fafc',
    fontSize: 19,
    fontWeight: '900',
    marginBottom: 8,
  },
  description: {
    color: '#94a3b8',
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 14,
  },
  bulletList: {
    backgroundColor: '#020617',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#1e293b',
    marginBottom: 16,
    gap: 6,
  },
  bulletItem: {
    color: '#cbd5e1',
    fontSize: 12,
    fontWeight: '600',
  },
  primaryBtn: {
    backgroundColor: '#10b981',
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
    marginBottom: 10,
  },
  primaryBtnText: {
    color: '#022c22',
    fontWeight: '900',
    fontSize: 14,
  },
  secondaryBtn: {
    backgroundColor: '#1e293b',
    paddingVertical: 13,
    borderRadius: 12,
    alignItems: 'center',
    marginBottom: 8,
  },
  secondaryBtnText: {
    color: '#38bdf8',
    fontWeight: '800',
    fontSize: 13,
  },
  backBtn: {
    paddingVertical: 10,
    alignItems: 'center',
  },
  backBtnText: {
    color: '#94a3b8',
    fontWeight: '700',
    fontSize: 12,
  },
});
