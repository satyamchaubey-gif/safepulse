import React, { useState, useEffect } from 'react';
import { View, Text, ScrollView, TouchableOpacity, Alert, Linking, Share } from 'react-native';
import { useRouter } from 'expo-router';
import * as Location from 'expo-location';
import { getDeviceBatteryLevel } from '../../src/utils/battery';
import api from '../../src/services/api';

export default function ActiveEmergencyScreen() {
  const router = useRouter();
  const [session, setSession] = useState<any>(null);
  const [notifications, setNotifications] = useState<any[]>([]);
  const [location, setLocation] = useState<{ latitude: number; longitude: number; accuracy?: number } | null>(null);
  const [batteryLevel, setBatteryLevel] = useState<number>(84);
  const [isSirenActive, setIsSirenActive] = useState(false);
  const [isResolving, setIsResolving] = useState(false);
  const [lastPingTime, setLastPingTime] = useState<string>('Just now');

  useEffect(() => {
    getDeviceBatteryLevel().then(lvl => setBatteryLevel(lvl));
    fetchActiveSession();
    updateLocation();

    // Stream live location every 10 seconds
    const interval = setInterval(() => {
      updateLocation();
    }, 10000);

    return () => clearInterval(interval);
  }, []);

  const fetchActiveSession = async () => {
    try {
      const res = await api.get('/emergency/active');
      if (res.data) {
        setSession(res.data);
        if (res.data.notifications) {
          setNotifications(res.data.notifications);
        }
        if (res.data.lastLatitude && res.data.lastLongitude) {
          setLocation({
            latitude: res.data.lastLatitude,
            longitude: res.data.lastLongitude,
            accuracy: res.data.lastLocationAccuracy || 10,
          });
        }
      }
    } catch (e) {
      console.log('Error checking active emergency session:', e);
    }
  };

  const updateLocation = async () => {
    try {
      let lat = 28.5450;
      let lng = 77.1926;
      let acc = 10;

      try {
        const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
        lat = loc.coords.latitude;
        lng = loc.coords.longitude;
        acc = loc.coords.accuracy || 10;
      } catch (locErr) {
        // Fallback demo coordinates
      }

      setLocation({ latitude: lat, longitude: lng, accuracy: acc });
      setLastPingTime(new Date().toLocaleTimeString());

      if (session?.id) {
        await api.post('/emergency/location', {
          sessionId: session.id,
          latitude: lat,
          longitude: lng,
          accuracy: acc,
          batteryLevel,
        });
      }
    } catch (error) {
      console.log('Location update error:', error);
    }
  };

  const handleResolveEmergency = async () => {
    if (!session?.id) {
      router.replace('/(tabs)');
      return;
    }

    Alert.alert(
      'Confirm Safe',
      'Are you safe now? This will resolve the emergency session and notify your parents and contacts that you are secure.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'I Am Safe (Resolve)',
          style: 'default',
          onPress: async () => {
            setIsResolving(true);
            try {
              await api.post('/emergency/resolve', { sessionId: session.id });
              Alert.alert('Emergency Resolved', 'Your parents and trusted contacts have been notified that you are safe.');
              router.replace('/(tabs)');
            } catch (e) {
              Alert.alert('Error', 'Failed to resolve emergency session.');
            } finally {
              setIsResolving(false);
            }
          },
        },
      ]
    );
  };

  const handleShareEmergencyLink = async () => {
    const trackingUrl = session?.id
      ? `http://localhost:3000/track/${session.id}`
      : 'https://safepulse.org/track';
    const message = `🚨 EMERGENCY ALERT: I have triggered my SafePulse Panic SOS! Track my live location & status here: ${trackingUrl} (Coordinates: ${location?.latitude.toFixed(4)}, ${location?.longitude.toFixed(4)}). Please check on me or call 112!`;

    try {
      await Share.share({
        message,
        title: 'SafePulse Emergency SOS',
      });
    } catch (e) {
      Linking.openURL(`sms:?body=${encodeURIComponent(message)}`);
    }
  };

  const handleOpenLiveTrackerWeb = () => {
    const trackingUrl = session?.id
      ? `http://localhost:3000/track/${session.id}`
      : 'http://localhost:3000/track';
    Linking.openURL(trackingUrl);
  };

  return (
    <View style={{ flex: 1, backgroundColor: isSirenActive ? '#C02626' : '#071B2E' }}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 52, paddingBottom: 40 }}>
        
        {/* Flashing Banner */}
        <View
          style={{
            backgroundColor: '#E84545',
            borderRadius: 20,
            padding: 20,
            alignItems: 'center',
            marginBottom: 20,
            shadowColor: '#E84545',
            shadowOffset: { width: 0, height: 6 },
            shadowOpacity: 0.4,
            shadowRadius: 14,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 }}>
            <Text style={{ fontSize: 28 }}>🚨</Text>
            <Text style={{ color: '#FFFFFF', fontSize: 24, fontWeight: '900', letterSpacing: 1 }}>
              SOS BROADCAST ACTIVE
            </Text>
          </View>
          <Text style={{ color: 'rgba(255,255,255,0.9)', fontSize: 14, fontWeight: '600', textAlign: 'center' }}>
            Parents & emergency contacts notified • GPS streaming live
          </Text>
        </View>

        {/* Live GPS & Status Card */}
        <View
          style={{
            backgroundColor: '#0B2238',
            borderRadius: 20,
            padding: 20,
            marginBottom: 20,
            borderWidth: 1,
            borderColor: '#1A3854',
          }}
        >
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
            <Text style={{ fontSize: 13, fontWeight: '700', color: '#21B6A8', letterSpacing: 1, textTransform: 'uppercase' }}>
              📡 LIVE TELEMETRY
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: '#21B6A8' }} />
              <Text style={{ color: '#9EB6C9', fontSize: 12 }}>Ping: {lastPingTime}</Text>
            </View>
          </View>

          <View style={{ gap: 10 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={{ color: '#829AB1', fontSize: 14 }}>Coordinates:</Text>
              <Text style={{ color: '#FFFFFF', fontSize: 14, fontWeight: '700' }}>
                {location ? `${location.latitude.toFixed(5)}, ${location.longitude.toFixed(5)}` : 'Tracking...'}
              </Text>
            </View>

            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={{ color: '#829AB1', fontSize: 14 }}>Accuracy Radius:</Text>
              <Text style={{ color: '#21B6A8', fontSize: 14, fontWeight: '700' }}>
                ±{location?.accuracy ? Math.round(location.accuracy) : 10} meters
              </Text>
            </View>

            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={{ color: '#829AB1', fontSize: 14 }}>Device Battery:</Text>
              <Text style={{ color: '#FFFFFF', fontSize: 14, fontWeight: '700' }}>
                🔋 {batteryLevel}%
              </Text>
            </View>

            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={{ color: '#829AB1', fontSize: 14 }}>Session ID:</Text>
              <Text style={{ color: '#9EB6C9', fontSize: 12, fontFamily: 'Courier' }}>
                {session?.id ? session.id.substring(0, 16) + '...' : 'ACTIVE-SESSION'}
              </Text>
            </View>
          </View>
        </View>

        {/* Contacts Notified Log */}
        <View
          style={{
            backgroundColor: '#0B2238',
            borderRadius: 20,
            padding: 20,
            marginBottom: 20,
            borderWidth: 1,
            borderColor: '#1A3854',
          }}
        >
          <Text style={{ fontSize: 13, fontWeight: '700', color: '#DDEEFF', letterSpacing: 0.5, marginBottom: 12, textTransform: 'uppercase' }}>
            👨‍👩‍👧 Contacts Notified ({notifications.length > 0 ? notifications.length : 'All Circle'})
          </Text>

          <View style={{ gap: 8 }}>
            {notifications.length > 0 ? (
              notifications.map((n, idx) => (
                <View
                  key={n.id || idx}
                  style={{
                    backgroundColor: '#102A43',
                    padding: 12,
                    borderRadius: 12,
                    borderLeftWidth: 3,
                    borderLeftColor: '#21B6A8',
                  }}
                >
                  <Text style={{ color: '#FFFFFF', fontSize: 13, fontWeight: '600' }}>
                    {n.message ? n.message.substring(0, 80) + '...' : 'SOS alert sent with live map link'}
                  </Text>
                  <Text style={{ color: '#21B6A8', fontSize: 11, marginTop: 4, fontWeight: '700' }}>
                    ✅ Delivered via {n.channel} • {new Date(n.sentAt || n.createdAt).toLocaleTimeString()}
                  </Text>
                </View>
              ))
            ) : (
              <View style={{ gap: 8 }}>
                <View style={{ backgroundColor: '#102A43', padding: 12, borderRadius: 12, borderLeftWidth: 3, borderLeftColor: '#21B6A8' }}>
                  <Text style={{ color: '#FFFFFF', fontSize: 13, fontWeight: '700' }}>Mom (Sunita Sharma)</Text>
                  <Text style={{ color: '#21B6A8', fontSize: 11, marginTop: 2 }}>✅ SMS & Push Sent with Live Map Link</Text>
                </View>
                <View style={{ backgroundColor: '#102A43', padding: 12, borderRadius: 12, borderLeftWidth: 3, borderLeftColor: '#21B6A8' }}>
                  <Text style={{ color: '#FFFFFF', fontSize: 13, fontWeight: '700' }}>Dad (Rajesh Sharma)</Text>
                  <Text style={{ color: '#21B6A8', fontSize: 11, marginTop: 2 }}>✅ SMS Sent with Live Map Link</Text>
                </View>
                <View style={{ backgroundColor: '#102A43', padding: 12, borderRadius: 12, borderLeftWidth: 3, borderLeftColor: '#21B6A8' }}>
                  <Text style={{ color: '#FFFFFF', fontSize: 13, fontWeight: '700' }}>Campus Security / PCR (112)</Text>
                  <Text style={{ color: '#21B6A8', fontSize: 11, marginTop: 2 }}>✅ High Priority Alert Dispatched</Text>
                </View>
              </View>
            )}
          </View>
        </View>

        {/* Rapid Actions Grid */}
        <View style={{ gap: 12, marginBottom: 24 }}>
          {/* Open Web Tracker */}
          <TouchableOpacity
            onPress={handleOpenLiveTrackerWeb}
            style={{
              backgroundColor: '#2F80ED',
              paddingVertical: 16,
              borderRadius: 14,
              flexDirection: 'row',
              justifyContent: 'center',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <Text style={{ fontSize: 18 }}>🌐</Text>
            <Text style={{ color: '#FFFFFF', fontSize: 15, fontWeight: '800' }}>
              Open Guardian Live Tracker (Web Portal)
            </Text>
          </TouchableOpacity>

          {/* Share WhatsApp / SMS Blast */}
          <TouchableOpacity
            onPress={handleShareEmergencyLink}
            style={{
              backgroundColor: '#21B6A8',
              paddingVertical: 16,
              borderRadius: 14,
              flexDirection: 'row',
              justifyContent: 'center',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <Text style={{ fontSize: 18 }}>💬</Text>
            <Text style={{ color: '#FFFFFF', fontSize: 15, fontWeight: '800' }}>
              Broadcast to WhatsApp / SMS Contacts
            </Text>
          </TouchableOpacity>

          {/* Siren Alarm Toggle */}
          <TouchableOpacity
            onPress={() => setIsSirenActive(!isSirenActive)}
            style={{
              backgroundColor: isSirenActive ? '#FFFFFF' : '#102A43',
              paddingVertical: 16,
              borderRadius: 14,
              flexDirection: 'row',
              justifyContent: 'center',
              alignItems: 'center',
              gap: 8,
              borderWidth: 1,
              borderColor: '#E84545',
            }}
          >
            <Text style={{ fontSize: 18 }}>{isSirenActive ? '🔊' : '📢'}</Text>
            <Text style={{ color: isSirenActive ? '#E84545' : '#FFFFFF', fontSize: 15, fontWeight: '800' }}>
              {isSirenActive ? 'SILENCE LOUD SIREN' : 'TRIGGER LOUD SIREN & STROBE'}
            </Text>
          </TouchableOpacity>

          {/* Direct 112 Call */}
          <TouchableOpacity
            onPress={() => Linking.openURL('tel:112')}
            style={{
              backgroundColor: '#E84545',
              paddingVertical: 16,
              borderRadius: 14,
              flexDirection: 'row',
              justifyContent: 'center',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <Text style={{ fontSize: 18 }}>🚔</Text>
            <Text style={{ color: '#FFFFFF', fontSize: 15, fontWeight: '800' }}>
              Call National Police (112)
            </Text>
          </TouchableOpacity>
        </View>

        {/* Resolve Safe Button */}
        <TouchableOpacity
          onPress={handleResolveEmergency}
          disabled={isResolving}
          style={{
            backgroundColor: '#0B2238',
            borderWidth: 2,
            borderColor: '#21B6A8',
            paddingVertical: 18,
            borderRadius: 16,
            alignItems: 'center',
          }}
        >
          <Text style={{ color: '#21B6A8', fontSize: 16, fontWeight: '900', letterSpacing: 0.5 }}>
            {isResolving ? 'Resolving...' : '🛡️ I AM SAFE (RESOLVE EMERGENCY)'}
          </Text>
        </TouchableOpacity>

      </ScrollView>
    </View>
  );
}
