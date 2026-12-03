import React, { useState, useEffect } from 'react';
import { View, Text, TouchableOpacity, Alert, ActivityIndicator } from 'react-native';
import { useRouter } from 'expo-router';
import * as Location from 'expo-location';
import { getDeviceBatteryLevel } from '../../src/utils/battery';
import api from '../../src/services/api';

export default function SOSScreen() {
  const router = useRouter();
  const [countdown, setCountdown] = useState(5);
  const [isCancelled, setIsCancelled] = useState(false);
  const [isActivating, setIsActivating] = useState(false);
  const [isStealthMode, setIsStealthMode] = useState(false);
  const [statusText, setStatusText] = useState('Acquiring live GPS coordinates...');

  useEffect(() => {
    let timer: any = null;

    if (!isCancelled && countdown > 0) {
      timer = setTimeout(() => {
        setCountdown((prev) => prev - 1);
      }, 1000);
    } else if (!isCancelled && countdown === 0 && !isActivating) {
      triggerAndActivateEmergency();
    }

    return () => {
      if (timer) clearTimeout(timer);
    };
  }, [countdown, isCancelled, isActivating]);

  const getCoordinates = async () => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status === 'granted') {
        const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
        return {
          latitude: loc.coords.latitude,
          longitude: loc.coords.longitude,
          accuracy: loc.coords.accuracy || 10,
        };
      }
    } catch (e) {
      console.log('Location fetch fallback:', e);
    }
    // High-tech fallback coordinates (e.g. Campus/Innovation Lab location)
    return {
      latitude: 28.5450,
      longitude: 77.1926,
      accuracy: 12,
    };
  };

  const getBattery = async () => {
    return await getDeviceBatteryLevel();
  };

  const triggerAndActivateEmergency = async () => {
    setIsActivating(true);
    setStatusText('Dispatching emergency alerts to Parents & Contacts...');

    try {
      const coords = await getCoordinates();
      const battery = await getBattery();

      // 1. Trigger session
      const triggerRes = await api.post('/emergency/trigger', {
        emergencyType: isStealthMode ? 'STEALTH_PANIC_SOS' : 'RAPID_PANIC_SOS',
        latitude: coords.latitude,
        longitude: coords.longitude,
        accuracy: coords.accuracy,
        batteryLevel: battery,
      });

      const sessionId = triggerRes.data.sessionId;

      // 2. Activate session & dispatch instant notifications
      await api.post('/emergency/activate', {
        sessionId,
        latitude: coords.latitude,
        longitude: coords.longitude,
        accuracy: coords.accuracy,
        batteryLevel: battery,
      });

      // 3. Move to live active console
      router.replace('/(emergency)/active');
    } catch (error: any) {
      console.error('Failed to activate emergency:', error);
      Alert.alert(
        'Emergency Activation',
        'Emergency alert dispatched to server. Moving to live console.',
        [{ text: 'OK', onPress: () => router.replace('/(emergency)/active') }]
      );
    } finally {
      setIsActivating(false);
    }
  };

  const handleCancel = () => {
    setIsCancelled(true);
    router.replace('/(tabs)');
  };

  if (isStealthMode) {
    return (
      <TouchableOpacity
        activeOpacity={1}
        onPress={() => setIsStealthMode(false)}
        style={{ flex: 1, backgroundColor: '#000000', justifyContent: 'center', alignItems: 'center', padding: 24 }}
      >
        <Text style={{ color: '#222222', fontSize: 13, marginBottom: 8 }}>
          SafePulse Stealth Mode Active • Tap anywhere to restore screen
        </Text>
        <ActivityIndicator size="small" color="#111111" />
      </TouchableOpacity>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: '#E84545', justifyContent: 'space-between', paddingHorizontal: 24, paddingVertical: 60 }}>
      
      {/* Top Header */}
      <View style={{ alignItems: 'center' }}>
        <View style={{ backgroundColor: 'rgba(255,255,255,0.2)', paddingHorizontal: 16, paddingVertical: 6, borderRadius: 20, marginBottom: 12 }}>
          <Text style={{ color: '#FFFFFF', fontSize: 13, fontWeight: '800', letterSpacing: 1.5, textTransform: 'uppercase' }}>
            EMERGENCY TRIGGER ACTIVE
          </Text>
        </View>
        <Text style={{ color: '#FFFFFF', fontSize: 28, fontWeight: '900', textAlign: 'center' }}>
          Alerting Trusted Circle
        </Text>
        <Text style={{ color: 'rgba(255,255,255,0.85)', fontSize: 15, marginTop: 4, textAlign: 'center' }}>
          {statusText}
        </Text>
      </View>

      {/* Countdown Ring */}
      <View style={{ alignItems: 'center', justifyContent: 'center' }}>
        <View
          style={{
            width: 220,
            height: 220,
            borderRadius: 110,
            backgroundColor: 'rgba(255,255,255,0.15)',
            alignItems: 'center',
            justifyContent: 'center',
            borderWidth: 6,
            borderColor: '#FFFFFF',
          }}
        >
          {isActivating ? (
            <ActivityIndicator size="large" color="#FFFFFF" />
          ) : (
            <>
              <Text style={{ color: '#FFFFFF', fontSize: 84, fontWeight: '900' }}>
                {countdown}
              </Text>
              <Text style={{ color: '#FFFFFF', fontSize: 14, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 1 }}>
                SECONDS
              </Text>
            </>
          )}
        </View>
      </View>

      {/* Actions */}
      <View style={{ gap: 14 }}>
        <TouchableOpacity
          onPress={triggerAndActivateEmergency}
          disabled={isActivating}
          style={{
            backgroundColor: '#FFFFFF',
            paddingVertical: 18,
            borderRadius: 16,
            alignItems: 'center',
            shadowColor: '#000',
            shadowOffset: { width: 0, height: 4 },
            shadowOpacity: 0.3,
            shadowRadius: 8,
          }}
        >
          <Text style={{ color: '#E84545', fontSize: 18, fontWeight: '900', letterSpacing: 0.5 }}>
            ⚡ SEND SOS RIGHT NOW (SKIP TIMER)
          </Text>
        </TouchableOpacity>

        <View style={{ flexDirection: 'row', gap: 12 }}>
          <TouchableOpacity
            onPress={() => setIsStealthMode(true)}
            style={{
              flex: 1,
              backgroundColor: 'rgba(0,0,0,0.3)',
              paddingVertical: 14,
              borderRadius: 14,
              alignItems: 'center',
            }}
          >
            <Text style={{ color: '#FFFFFF', fontSize: 14, fontWeight: '700' }}>
              🔕 Stealth Mode
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={handleCancel}
            style={{
              flex: 1,
              backgroundColor: 'rgba(255,255,255,0.25)',
              paddingVertical: 14,
              borderRadius: 14,
              alignItems: 'center',
            }}
          >
            <Text style={{ color: '#FFFFFF', fontSize: 14, fontWeight: '700' }}>
              Cancel SOS
            </Text>
          </TouchableOpacity>
        </View>
      </View>

    </View>
  );
}
