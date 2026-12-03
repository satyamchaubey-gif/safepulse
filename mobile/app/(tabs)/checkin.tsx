import React, { useState, useEffect } from 'react';
import { View, Text, ScrollView, Alert, Modal, TouchableOpacity, ActivityIndicator } from 'react-native';
import { Input } from '../../src/components/Input';
import api from '../../src/services/api';

export default function CheckInScreen() {
  const [checkIns, setCheckIns] = useState<any[]>([]);
  const [isModalVisible, setIsModalVisible] = useState(false);
  const [title, setTitle] = useState('Walking from Innovation Lab to Hostel');
  const [durationMins, setDurationMins] = useState(20);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    fetchCheckIns();
  }, []);

  const fetchCheckIns = async () => {
    try {
      const response = await api.get('/checkins');
      setCheckIns(response.data);
    } catch (error) {
      console.error('Error fetching check-ins:', error);
    }
  };

  const handleCreateCheckIn = async () => {
    if (!title) {
      Alert.alert('Error', 'Please enter a destination or activity title');
      return;
    }

    setIsLoading(true);
    try {
      const expectedDate = new Date(Date.now() + durationMins * 60 * 1000);

      await api.post('/checkins', {
        title,
        destinationLatitude: 28.5450,
        destinationLongitude: 77.1926,
        expectedArrival: expectedDate.toISOString(),
      });

      setIsModalVisible(false);
      setTitle('');
      fetchCheckIns();
      Alert.alert('Safe Arrival Active', `Your circle will be alerted if you do not check in within ${durationMins} minutes.`);
    } catch (error) {
      Alert.alert('Error', 'Failed to create check-in');
    } finally {
      setIsLoading(false);
    }
  };

  const handleCompleteCheckIn = async (id: string) => {
    try {
      await api.put(`/checkins/${id}/complete`, {});
      fetchCheckIns();
      Alert.alert('Checked In Safe', 'Great! Your circle has been notified that you arrived safely.');
    } catch (error) {
      Alert.alert('Error', 'Failed to complete check-in');
    }
  };

  const handleDeleteCheckIn = async (id: string) => {
    try {
      await api.delete(`/checkins/${id}`);
      fetchCheckIns();
    } catch (error) {
      Alert.alert('Error', 'Failed to delete check-in');
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: '#071B2E' }}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 56, paddingBottom: 40 }}>
        
        {/* Header */}
        <View style={{ marginBottom: 24 }}>
          <Text style={{ fontSize: 13, fontWeight: '700', color: '#21B6A8', letterSpacing: 1, textTransform: 'uppercase' }}>
            PROACTIVE TRAVEL SAFETY
          </Text>
          <Text style={{ fontSize: 28, fontWeight: '800', color: '#FFFFFF', marginTop: 2 }}>
            Safe Arrival Timer
          </Text>
          <Text style={{ fontSize: 14, color: '#9EB6C9', marginTop: 4 }}>
            Set a deadline when commuting alone. If you don't confirm safe arrival, your circle is alerted automatically.
          </Text>
        </View>

        {/* Check-Ins List */}
        <View style={{ gap: 12, marginBottom: 24 }}>
          {checkIns.map((checkIn: any) => {
            const isCompleted = checkIn.status === 'COMPLETED';
            const expected = new Date(checkIn.expectedArrival);
            const isOverdue = !isCompleted && expected.getTime() < Date.now();

            return (
              <View
                key={checkIn.id}
                style={{
                  backgroundColor: '#0B2238',
                  borderRadius: 18,
                  padding: 18,
                  borderWidth: 1,
                  borderColor: isOverdue ? '#E84545' : isCompleted ? '#21B6A8' : '#1A3854',
                }}
              >
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 }}>
                  <View style={{ flex: 1, marginRight: 10 }}>
                    <Text style={{ fontSize: 17, fontWeight: '800', color: '#FFFFFF' }}>
                      {checkIn.title}
                    </Text>
                    <Text style={{ color: '#829AB1', fontSize: 13, marginTop: 4 }}>
                      Expected Arrival: {expected.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </Text>
                  </View>

                  <View
                    style={{
                      backgroundColor: isCompleted ? '#DDF6F2' : isOverdue ? '#FFE6E6' : '#DDEEFF',
                      paddingHorizontal: 8,
                      paddingVertical: 4,
                      borderRadius: 8,
                    }}
                  >
                    <Text
                      style={{
                        color: isCompleted ? '#21B6A8' : isOverdue ? '#E84545' : '#2F80ED',
                        fontSize: 11,
                        fontWeight: '800',
                      }}
                    >
                      {isCompleted ? 'ARRIVED SAFE' : isOverdue ? 'OVERDUE' : 'IN TRANSIT'}
                    </Text>
                  </View>
                </View>

                {/* Actions */}
                <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
                  {!isCompleted && (
                    <TouchableOpacity
                      onPress={() => handleCompleteCheckIn(checkIn.id)}
                      style={{
                        flex: 1,
                        backgroundColor: '#21B6A8',
                        paddingVertical: 10,
                        borderRadius: 10,
                        alignItems: 'center',
                      }}
                    >
                      <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 13 }}>
                        ✓ I Arrived Safely
                      </Text>
                    </TouchableOpacity>
                  )}

                  <TouchableOpacity
                    onPress={() => handleDeleteCheckIn(checkIn.id)}
                    style={{
                      paddingHorizontal: 16,
                      paddingVertical: 10,
                      backgroundColor: '#102A43',
                      borderRadius: 10,
                      alignItems: 'center',
                    }}
                  >
                    <Text style={{ color: '#829AB1', fontSize: 13, fontWeight: '700' }}>Cancel</Text>
                  </TouchableOpacity>
                </View>
              </View>
            );
          })}

          {checkIns.length === 0 && (
            <View style={{ alignItems: 'center', paddingVertical: 40, backgroundColor: '#0B2238', borderRadius: 18, borderWidth: 1, borderColor: '#1A3854' }}>
              <Text style={{ fontSize: 32, marginBottom: 8 }}>📍</Text>
              <Text style={{ color: '#829AB1', fontSize: 15, fontWeight: '600' }}>No active check-ins</Text>
              <Text style={{ color: '#536579', fontSize: 13, marginTop: 4 }}>Going somewhere late? Set a safe arrival timer.</Text>
            </View>
          )}
        </View>

        {/* Create Check-in Button */}
        <TouchableOpacity
          onPress={() => setIsModalVisible(true)}
          style={{
            backgroundColor: '#21B6A8',
            paddingVertical: 16,
            borderRadius: 16,
            alignItems: 'center',
          }}
        >
          <Text style={{ color: '#FFFFFF', fontSize: 16, fontWeight: '800' }}>
            + Start Safe Arrival Timer
          </Text>
        </TouchableOpacity>

        {/* Create Modal */}
        <Modal visible={isModalVisible} animationType="slide" transparent>
          <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.7)' }}>
            <View style={{ backgroundColor: '#0B2238', padding: 24, borderTopLeftRadius: 28, borderTopRightRadius: 28, borderWidth: 1, borderColor: '#1A3854' }}>
              
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
                <Text style={{ fontSize: 20, fontWeight: '800', color: '#FFFFFF' }}>
                  New Safe Arrival Timer
                </Text>
                <TouchableOpacity onPress={() => setIsModalVisible(false)}>
                  <Text style={{ color: '#829AB1', fontSize: 20, fontWeight: '700' }}>✕</Text>
                </TouchableOpacity>
              </View>

              <Input
                label="Destination / Commute Title"
                value={title}
                onChangeText={setTitle}
                placeholder="e.g. Walking to Metro / Cab ride home"
              />

              <Text style={{ color: '#829AB1', fontSize: 13, fontWeight: '700', marginBottom: 8, marginTop: 8 }}>
                Expected Commute Duration:
              </Text>
              <View style={{ flexDirection: 'row', gap: 8, marginBottom: 20 }}>
                {[15, 30, 45, 60].map((mins) => (
                  <TouchableOpacity
                    key={mins}
                    onPress={() => setDurationMins(mins)}
                    style={{
                      flex: 1,
                      backgroundColor: durationMins === mins ? '#21B6A8' : '#102A43',
                      paddingVertical: 12,
                      borderRadius: 10,
                      alignItems: 'center',
                    }}
                  >
                    <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 13 }}>
                      {mins}m
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <View style={{ flexDirection: 'row', gap: 12, marginTop: 10 }}>
                <TouchableOpacity
                  onPress={() => setIsModalVisible(false)}
                  style={{
                    flex: 1,
                    backgroundColor: '#102A43',
                    paddingVertical: 14,
                    borderRadius: 12,
                    alignItems: 'center',
                  }}
                >
                  <Text style={{ color: '#FFFFFF', fontWeight: '700' }}>Cancel</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={handleCreateCheckIn}
                  disabled={isLoading}
                  style={{
                    flex: 1,
                    backgroundColor: '#21B6A8',
                    paddingVertical: 14,
                    borderRadius: 12,
                    alignItems: 'center',
                  }}
                >
                  <Text style={{ color: '#FFFFFF', fontWeight: '800' }}>
                    {isLoading ? 'Starting...' : 'Start Timer'}
                  </Text>
                </TouchableOpacity>
              </View>

            </View>
          </View>
        </Modal>

      </ScrollView>
    </View>
  );
}
