import React from 'react';
import { Tabs } from 'expo-router';
import { Text } from 'react-native';

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          backgroundColor: '#0f172a',
          borderTopColor: '#1e293b',
          height: 64,
          paddingBottom: 8,
          paddingTop: 6,
        },
        tabBarActiveTintColor: '#10b981',
        tabBarInactiveTintColor: '#94a3b8',
        tabBarLabelStyle: {
          fontSize: 10,
          fontWeight: '700',
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Live Match',
          tabBarIcon: ({ color }) => <Text style={{ color, fontSize: 18 }}>⏱️</Text>,
        }}
      />
      <Tabs.Screen
        name="teams"
        options={{
          title: 'Web & Account',
          tabBarIcon: ({ color }) => <Text style={{ color, fontSize: 18 }}>🌐</Text>,
        }}
      />
      {/* Legacy planning tabs hidden from bottom tab bar — full planning lives on SubShuffle Web */}
      <Tabs.Screen
        name="matrix"
        options={{
          href: null,
        }}
      />
      <Tabs.Screen
        name="squad"
        options={{
          href: null,
        }}
      />
      <Tabs.Screen
        name="fixtures"
        options={{
          href: null,
        }}
      />
      <Tabs.Screen
        name="dashboard"
        options={{
          href: null,
        }}
      />
    </Tabs>
  );
}
