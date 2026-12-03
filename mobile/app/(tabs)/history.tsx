import React, { useState, useEffect } from 'react';
import { View, Text, ScrollView, TouchableOpacity, RefreshControl } from 'react-native';
import api from '../../src/services/api';

export default function HistoryScreen() {
  const [sessions, setSessions] = useState<any[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    fetchHistory();
  }, []);

  const fetchHistory = async () => {
    try {
      const response = await api.get('/emergency/history');
      setSessions(response.data);
    } catch (error) {
      console.error('Error fetching history:', error);
    }
  };

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchHistory();
    setRefreshing(false);
  };

  return (
    <View style={{ flex: 1, backgroundColor: '#071B2E' }}>
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 56, paddingBottom: 40 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#21B6A8" />}
      >
        <View style={{ marginBottom: 24 }}>
          <Text style={{ fontSize: 13, fontWeight: '700', color: '#536579', letterSpacing: 1, textTransform: 'uppercase' }}>
            ACCOUNTABILITY & AUDIT
          </Text>
          <Text style={{ fontSize: 28, fontWeight: '800', color: '#FFFFFF', marginTop: 2 }}>
            Emergency History
          </Text>
          <Text style={{ fontSize: 14, color: '#9EB6C9', marginTop: 4 }}>
            Log of all past emergency activations, alerts dispatched, and safe resolutions.
          </Text>
        </View>

        <View style={{ gap: 12 }}>
          {sessions.map((session: any) => {
            const isResolved = session.status === 'RESOLVED';
            const isActive = session.status === 'ACTIVE';

            return (
              <View
                key={session.id}
                style={{
                  backgroundColor: '#0B2238',
                  borderRadius: 18,
                  padding: 16,
                  borderWidth: 1,
                  borderColor: isActive ? '#E84545' : '#1A3854',
                }}
              >
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                  <Text style={{ fontSize: 16, fontWeight: '800', color: '#FFFFFF' }}>
                    {session.emergencyType ? session.emergencyType.replace(/_/g, ' ') : 'PANIC SOS'}
                  </Text>
                  <View
                    style={{
                      backgroundColor: isActive ? '#FFE6E6' : isResolved ? '#DDF6F2' : '#EEF4F8',
                      paddingHorizontal: 8,
                      paddingVertical: 3,
                      borderRadius: 6,
                    }}
                  >
                    <Text
                      style={{
                        color: isActive ? '#E84545' : isResolved ? '#21B6A8' : '#536579',
                        fontSize: 11,
                        fontWeight: '800',
                      }}
                    >
                      {session.status}
                    </Text>
                  </View>
                </View>

                <View style={{ gap: 4, marginTop: 4 }}>
                  <Text style={{ color: '#829AB1', fontSize: 13 }}>
                    Triggered: {new Date(session.startedAt).toLocaleString()}
                  </Text>
                  {session.endedAt && (
                    <Text style={{ color: '#21B6A8', fontSize: 13 }}>
                      Resolved Safe: {new Date(session.endedAt).toLocaleTimeString()}
                    </Text>
                  )}
                  {session.lastLatitude && session.lastLongitude && (
                    <Text style={{ color: '#9EB6C9', fontSize: 12, marginTop: 2 }}>
                      📍 Coordinates: {session.lastLatitude.toFixed(4)}, {session.lastLongitude.toFixed(4)}
                    </Text>
                  )}
                </View>
              </View>
            );
          })}

          {sessions.length === 0 && (
            <View style={{ alignItems: 'center', paddingVertical: 40, backgroundColor: '#0B2238', borderRadius: 18, borderWidth: 1, borderColor: '#1A3854' }}>
              <Text style={{ fontSize: 32, marginBottom: 8 }}>📜</Text>
              <Text style={{ color: '#829AB1', fontSize: 15, fontWeight: '600' }}>No emergency events on record</Text>
              <Text style={{ color: '#536579', fontSize: 13, marginTop: 4 }}>Any emergency triggers will be securely archived here</Text>
            </View>
          )}
        </View>
      </ScrollView>
    </View>
  );
}
