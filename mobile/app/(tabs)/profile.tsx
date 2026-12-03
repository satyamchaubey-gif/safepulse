import React, { useState, useEffect } from 'react';
import { View, Text, ScrollView, Alert, TouchableOpacity } from 'react-native';
import { useRouter } from 'expo-router';
import { Input } from '../../src/components/Input';
import api from '../../src/services/api';
import { useAuthStore } from '../../src/store/useAuthStore';

export default function ProfileScreen() {
  const router = useRouter();
  const { user, logout } = useAuthStore();
  const [profile, setProfile] = useState({
    fullName: '',
    emergencyBloodGroup: '',
    profilePhoto: '',
  });
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    fetchProfile();
  }, []);

  const fetchProfile = async () => {
    try {
      const response = await api.get('/profile');
      setProfile({
        fullName: response.data.fullName || '',
        emergencyBloodGroup: response.data.emergencyBloodGroup || '',
        profilePhoto: response.data.profilePhoto || '',
      });
      if (response.data.user) {
        setPhone(response.data.user.phone || '');
        setEmail(response.data.user.email || '');
      }
    } catch (error) {
      console.error('Error fetching profile:', error);
    }
  };

  const handleUpdateProfile = async () => {
    setIsLoading(true);
    try {
      await api.put('/profile', profile);
      Alert.alert('Profile Saved', 'Your emergency medical profile has been updated.');
    } catch (error) {
      Alert.alert('Error', 'Failed to update profile');
    } finally {
      setIsLoading(false);
    }
  };

  const handleLogout = async () => {
    Alert.alert(
      'Sign Out',
      'Are you sure you want to log out of SafePulse?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Sign Out',
          style: 'destructive',
          onPress: async () => {
            await logout();
            router.replace('/(auth)/login');
          },
        },
      ]
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: '#071B2E' }}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 56, paddingBottom: 40 }}>
        
        {/* Header */}
        <View style={{ marginBottom: 24 }}>
          <Text style={{ fontSize: 13, fontWeight: '700', color: '#2F80ED', letterSpacing: 1, textTransform: 'uppercase' }}>
            SAFETY IDENTITY
          </Text>
          <Text style={{ fontSize: 28, fontWeight: '800', color: '#FFFFFF', marginTop: 2 }}>
            My Safety Profile
          </Text>
          <Text style={{ fontSize: 14, color: '#9EB6C9', marginTop: 4 }}>
            First responders and guardians see this information during emergency dispatch.
          </Text>
        </View>

        <View
          style={{
            backgroundColor: '#0B2238',
            borderRadius: 20,
            padding: 20,
            borderWidth: 1,
            borderColor: '#1A3854',
            marginBottom: 24,
          }}
        >
          <View style={{ alignItems: 'center', marginBottom: 20 }}>
            <View
              style={{
                width: 72,
                height: 72,
                borderRadius: 36,
                backgroundColor: '#E84545',
                alignItems: 'center',
                justifyContent: 'center',
                borderWidth: 3,
                borderColor: '#FFFFFF',
              }}
            >
              <Text style={{ fontSize: 32, fontWeight: '800', color: '#FFFFFF' }}>
                {profile.fullName ? profile.fullName.charAt(0).toUpperCase() : 'P'}
              </Text>
            </View>
            <Text style={{ color: '#FFFFFF', fontSize: 18, fontWeight: '800', marginTop: 10 }}>
              {profile.fullName || 'SafePulse Member'}
            </Text>
            <Text style={{ color: '#829AB1', fontSize: 13, marginTop: 2 }}>
              {email || user?.email || 'priya@safepulse.org'}
            </Text>
          </View>

          <Input
            label="Full Legal Name"
            value={profile.fullName}
            onChangeText={(text) => setProfile({ ...profile, fullName: text })}
            placeholder="Priya Sharma"
          />

          <Input
            label="Emergency Blood Group (for Paramedics)"
            value={profile.emergencyBloodGroup}
            onChangeText={(text) => setProfile({ ...profile, emergencyBloodGroup: text })}
            placeholder="e.g. B+, O+, AB-"
          />

          <Input
            label="Emergency Medical Notes / Allergies"
            value={profile.profilePhoto}
            onChangeText={(text) => setProfile({ ...profile, profilePhoto: text })}
            placeholder="e.g. Asthma inhaler in bag, allergic to penicillin"
          />

          <TouchableOpacity
            onPress={handleUpdateProfile}
            disabled={isLoading}
            style={{
              backgroundColor: '#2F80ED',
              paddingVertical: 14,
              borderRadius: 12,
              alignItems: 'center',
              marginTop: 10,
            }}
          >
            <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 15 }}>
              {isLoading ? 'Saving...' : 'Save Emergency Profile'}
            </Text>
          </TouchableOpacity>
        </View>

        {/* Sign Out Button */}
        <TouchableOpacity
          onPress={handleLogout}
          style={{
            backgroundColor: '#102A43',
            borderWidth: 1,
            borderColor: '#E84545',
            paddingVertical: 14,
            borderRadius: 14,
            alignItems: 'center',
          }}
        >
          <Text style={{ color: '#E84545', fontWeight: '800', fontSize: 15 }}>
            Sign Out
          </Text>
        </TouchableOpacity>

      </ScrollView>
    </View>
  );
}
