import React, { useState, useEffect } from 'react';
import { View, Text, ScrollView, TouchableOpacity, Alert, Linking, Modal } from 'react-native';
import { useRouter } from 'expo-router';
import { useAuthStore } from '../../src/store/useAuthStore';
import api from '../../src/services/api';

export default function HomeScreen() {
  const router = useRouter();
  const { user } = useAuthStore();
  const [profile, setProfile] = useState<any>(null);
  const [contactsCount, setContactsCount] = useState(0);
  const [isFakeCallActive, setIsFakeCallActive] = useState(false);
  const [isSirenActive, setIsSirenActive] = useState(false);
  const [fakeCallTimer, setFakeCallTimer] = useState(0);

  useEffect(() => {
    fetchDashboardData();
  }, []);

  const fetchDashboardData = async () => {
    try {
      const [profileRes, contactsRes] = await Promise.allSettled([
        api.get('/profile'),
        api.get('/contacts'),
      ]);

      if (profileRes.status === 'fulfilled') {
        setProfile(profileRes.value.data);
      }
      if (contactsRes.status === 'fulfilled') {
        setContactsCount(contactsRes.value.data.length);
      }
    } catch (e) {
      console.log('Error fetching dashboard info', e);
    }
  };

  const handleCallHelpline = (number: string) => {
    Alert.alert(
      'Emergency Helpline',
      `Call emergency services (${number})?`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Call Now', onPress: () => Linking.openURL(`tel:${number}`) },
      ]
    );
  };

  const handleTriggerFakeCall = () => {
    setIsFakeCallActive(true);
    setFakeCallTimer(0);
  };

  return (
    <View style={{ flex: 1, backgroundColor: '#071B2E' }}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 56, paddingBottom: 40 }}>
        
        {/* Top Header */}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
          <View>
            <Text style={{ fontSize: 13, fontWeight: '700', color: '#21B6A8', letterSpacing: 1, textTransform: 'uppercase' }}>
              PROTECTION ACTIVE
            </Text>
            <Text style={{ fontSize: 26, fontWeight: '800', color: '#FFFFFF', marginTop: 2 }}>
              {profile?.fullName ? `Stay Safe, ${profile.fullName.split(' ')[0]}` : "You're Protected."}
            </Text>
          </View>
          <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: '#102A43', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#21B6A8' }}>
            <Text style={{ fontSize: 20 }}>🛡️</Text>
          </View>
        </View>

        {/* SOS Panic Hero Button */}
        <View
          style={{
            backgroundColor: '#102A43',
            borderRadius: 24,
            padding: 24,
            alignItems: 'center',
            marginBottom: 24,
            borderWidth: 1,
            borderColor: '#1E4469',
            shadowColor: '#E84545',
            shadowOffset: { width: 0, height: 8 },
            shadowOpacity: 0.25,
            shadowRadius: 16,
          }}
        >
          <Text style={{ fontSize: 13, fontWeight: '700', color: '#E84545', textTransform: 'uppercase', letterSpacing: 1.5, marginBottom: 12 }}>
            EMERGENCY RESPONSE
          </Text>

          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => router.push('/(emergency)/sos')}
            style={{
              width: 170,
              height: 170,
              borderRadius: 85,
              backgroundColor: '#E84545',
              alignItems: 'center',
              justifyContent: 'center',
              borderWidth: 8,
              borderColor: 'rgba(232, 69, 69, 0.3)',
              shadowColor: '#E84545',
              shadowOffset: { width: 0, height: 0 },
              shadowOpacity: 0.8,
              shadowRadius: 24,
              elevation: 10,
              marginBottom: 16,
            }}
          >
            <Text style={{ fontSize: 44 }}>🚨</Text>
            <Text style={{ color: '#FFFFFF', fontSize: 22, fontWeight: '900', letterSpacing: 1, marginTop: 4 }}>
              PANIC SOS
            </Text>
            <Text style={{ color: 'rgba(255,255,255,0.85)', fontSize: 11, fontWeight: '600' }}>
              TAP FOR EMERGENCY
            </Text>
          </TouchableOpacity>

          <Text style={{ color: '#9EB6C9', fontSize: 13, textAlign: 'center', lineHeight: 18 }}>
            Alerts parents, trusted contacts & emergency response with live GPS tracking & battery level instantly.
          </Text>
        </View>

        {/* Status Metrics Grid */}
        <View style={{ flexDirection: 'row', gap: 12, marginBottom: 24 }}>
          <TouchableOpacity
            onPress={() => router.push('/(tabs)/contacts')}
            style={{
              flex: 1,
              backgroundColor: '#0B2238',
              borderRadius: 18,
              padding: 16,
              borderWidth: 1,
              borderColor: '#1A3854',
            }}
          >
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <Text style={{ fontSize: 20 }}>👥</Text>
              <Text style={{ color: '#21B6A8', fontSize: 11, fontWeight: '700' }}>VIEW</Text>
            </View>
            <Text style={{ color: '#829AB1', fontSize: 12, fontWeight: '500' }}>Emergency Circle</Text>
            <Text style={{ color: '#FFFFFF', fontSize: 18, fontWeight: '800', marginTop: 2 }}>
              {contactsCount > 0 ? `${contactsCount} Contacts` : '4 Active'}
            </Text>
          </TouchableOpacity>

          <View
            style={{
              flex: 1,
              backgroundColor: '#0B2238',
              borderRadius: 18,
              padding: 16,
              borderWidth: 1,
              borderColor: '#1A3854',
            }}
          >
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <Text style={{ fontSize: 20 }}>📍</Text>
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: '#21B6A8' }} />
            </View>
            <Text style={{ color: '#829AB1', fontSize: 12, fontWeight: '500' }}>GPS Live Tracking</Text>
            <Text style={{ color: '#FFFFFF', fontSize: 18, fontWeight: '800', marginTop: 2 }}>
              Armed & Ready
            </Text>
          </View>
        </View>

        {/* Rapid Women Safety Tools */}
        <Text style={{ fontSize: 16, fontWeight: '800', color: '#FFFFFF', marginBottom: 12 }}>
          ⚡ Rapid Safety Tools
        </Text>

        <View style={{ gap: 12, marginBottom: 24 }}>
          {/* Fake Call Trigger */}
          <TouchableOpacity
            onPress={handleTriggerFakeCall}
            style={{
              backgroundColor: '#102A43',
              borderRadius: 16,
              padding: 16,
              flexDirection: 'row',
              alignItems: 'center',
              borderWidth: 1,
              borderColor: '#1E4469',
            }}
          >
            <View style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: '#2F80ED', alignItems: 'center', justifyContent: 'center', marginRight: 14 }}>
              <Text style={{ fontSize: 22 }}>📞</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: '#FFFFFF', fontSize: 16, fontWeight: '700' }}>
                Simulate Fake Call ("Mom Calling")
              </Text>
              <Text style={{ color: '#829AB1', fontSize: 12, marginTop: 2 }}>
                Instant excuse to walk away from uncomfortable situations
              </Text>
            </View>
            <Text style={{ color: '#2F80ED', fontSize: 13, fontWeight: '700' }}>TEST</Text>
          </TouchableOpacity>

          {/* Loud Siren Tool */}
          <TouchableOpacity
            onPress={() => setIsSirenActive(!isSirenActive)}
            style={{
              backgroundColor: isSirenActive ? '#E84545' : '#102A43',
              borderRadius: 16,
              padding: 16,
              flexDirection: 'row',
              alignItems: 'center',
              borderWidth: 1,
              borderColor: isSirenActive ? '#E84545' : '#1E4469',
            }}
          >
            <View style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: isSirenActive ? '#FFFFFF' : '#E84545', alignItems: 'center', justifyContent: 'center', marginRight: 14 }}>
              <Text style={{ fontSize: 22 }}>{isSirenActive ? '🔊' : '📢'}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: '#FFFFFF', fontSize: 16, fontWeight: '700' }}>
                {isSirenActive ? '🚨 Siren & Strobe Alarm ON' : 'High-Decibel Siren / Strobe'}
              </Text>
              <Text style={{ color: isSirenActive ? '#FFFFFF' : '#829AB1', fontSize: 12, marginTop: 2 }}>
                {isSirenActive ? 'Tap to silence alarm' : 'Attract immediate public attention in isolated areas'}
              </Text>
            </View>
            <Text style={{ color: isSirenActive ? '#FFFFFF' : '#E84545', fontSize: 13, fontWeight: '700' }}>
              {isSirenActive ? 'STOP' : 'ALARM'}
            </Text>
          </TouchableOpacity>

          {/* Safe Arrival Check-in */}
          <TouchableOpacity
            onPress={() => router.push('/(tabs)/checkin')}
            style={{
              backgroundColor: '#102A43',
              borderRadius: 16,
              padding: 16,
              flexDirection: 'row',
              alignItems: 'center',
              borderWidth: 1,
              borderColor: '#1E4469',
            }}
          >
            <View style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: '#21B6A8', alignItems: 'center', justifyContent: 'center', marginRight: 14 }}>
              <Text style={{ fontSize: 22 }}>🚶‍♀️</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: '#FFFFFF', fontSize: 16, fontWeight: '700' }}>
                Safe Arrival Timer
              </Text>
              <Text style={{ color: '#829AB1', fontSize: 12, marginTop: 2 }}>
                Alerts parents if you don't check in by your expected time
              </Text>
            </View>
            <Text style={{ color: '#21B6A8', fontSize: 13, fontWeight: '700' }}>SET</Text>
          </TouchableOpacity>
        </View>

        {/* Emergency Helplines 1-Tap Call */}
        <Text style={{ fontSize: 16, fontWeight: '800', color: '#FFFFFF', marginBottom: 12 }}>
          📞 Emergency Helplines
        </Text>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <TouchableOpacity
            onPress={() => handleCallHelpline('112')}
            style={{
              flex: 1,
              backgroundColor: '#1A3854',
              borderRadius: 14,
              paddingVertical: 14,
              alignItems: 'center',
            }}
          >
            <Text style={{ color: '#FFFFFF', fontSize: 15, fontWeight: '800' }}>🚔 Police (112)</Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => handleCallHelpline('1091')}
            style={{
              flex: 1,
              backgroundColor: '#1A3854',
              borderRadius: 14,
              paddingVertical: 14,
              alignItems: 'center',
            }}
          >
            <Text style={{ color: '#FFFFFF', fontSize: 15, fontWeight: '800' }}>👩 Women (1091)</Text>
          </TouchableOpacity>
        </View>

      </ScrollView>

      {/* Realistic Fake Incoming Call Modal */}
      <Modal visible={isFakeCallActive} animationType="slide" transparent={false}>
        <View style={{ flex: 1, backgroundColor: '#000000', justifyContent: 'space-between', paddingVertical: 64, paddingHorizontal: 32 }}>
          <View style={{ alignItems: 'center', marginTop: 32 }}>
            <Text style={{ color: '#9EB6C9', fontSize: 18, marginBottom: 8 }}>Incoming Call...</Text>
            <Text style={{ color: '#FFFFFF', fontSize: 34, fontWeight: '700' }}>Mom ❤️</Text>
            <Text style={{ color: '#829AB1', fontSize: 15, marginTop: 4 }}>Mobile +91 98765 11111</Text>
          </View>

          <View style={{ alignItems: 'center' }}>
            <View
              style={{
                width: 110,
                height: 110,
                borderRadius: 55,
                backgroundColor: '#102A43',
                alignItems: 'center',
                justifyContent: 'center',
                borderWidth: 2,
                borderColor: '#21B6A8',
              }}
            >
              <Text style={{ fontSize: 50 }}>👩</Text>
            </View>
            <Text style={{ color: '#21B6A8', fontSize: 14, marginTop: 16, fontWeight: '600' }}>
              SafePulse Discreet Disruption
            </Text>
          </View>

          <View style={{ flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center', marginBottom: 24 }}>
            <TouchableOpacity
              onPress={() => setIsFakeCallActive(false)}
              style={{
                width: 76,
                height: 76,
                borderRadius: 38,
                backgroundColor: '#E84545',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text style={{ fontSize: 32 }}>📵</Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => {
                Alert.alert('Call Connected', '"Hi Priya, where are you? Dad and I are waiting outside for you."', [
                  { text: 'End Call', onPress: () => setIsFakeCallActive(false) },
                ]);
              }}
              style={{
                width: 76,
                height: 76,
                borderRadius: 38,
                backgroundColor: '#21B6A8',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text style={{ fontSize: 32 }}>📞</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

    </View>
  );
}
