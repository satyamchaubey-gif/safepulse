import React, { useState } from 'react';
import { View, Text, ScrollView, Alert, TouchableOpacity } from 'react-native';
import { useRouter } from 'expo-router';
import { Button } from '../../src/components/Button';
import { Input } from '../../src/components/Input';
import api from '../../src/services/api';
import { useAuthStore } from '../../src/store/useAuthStore';
import { safeStorage } from '../../src/utils/storage';

export default function SignupScreen() {
  const router = useRouter();
  const setAuth = useAuthStore((state) => state.setAuth);
  const [formData, setFormData] = useState({
    fullName: '',
    email: '',
    phone: '',
    password: '',
    confirmPassword: '',
    role: 'USER',
  });
  const [isLoading, setIsLoading] = useState(false);

  const handleSignup = async () => {
    const { fullName, email, phone, password, confirmPassword, role } = formData;

    if (!fullName || !email || !phone || !password || !confirmPassword) {
      Alert.alert('Error', 'Please fill in all fields');
      return;
    }

    if (password !== confirmPassword) {
      Alert.alert('Error', 'Passwords do not match');
      return;
    }

    setIsLoading(true);
    try {
      const response = await api.post('/auth/register', {
        fullName,
        email,
        phone,
        password,
        role,
      });

      const { accessToken, refreshToken, user } = response.data;

      await safeStorage.setItem('accessToken', accessToken);
      await safeStorage.setItem('refreshToken', refreshToken);
      await setAuth(user);

      router.replace('/(tabs)');
    } catch (error: any) {
      const message = error.response?.data?.message || 'Signup failed. Please try again.';
      Alert.alert('Signup Error', message);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: '#071B2E' }}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 24, paddingVertical: 48 }}>
        <View style={{ marginBottom: 28, marginTop: 16 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 }}>
            <Text style={{ fontSize: 32 }}>🛡️</Text>
            <Text style={{ fontSize: 30, fontWeight: '800', color: '#FFFFFF' }}>SafePulse</Text>
          </View>
          <Text style={{ fontSize: 24, fontWeight: '800', color: '#DDEEFF', marginBottom: 4 }}>
            Create Account
          </Text>
          <Text style={{ fontSize: 14, color: '#829AB1' }}>
            Set up your protected safety profile and trusted circle
          </Text>
        </View>

        <View style={{ flex: 1 }}>
          <Input
            label="Full Name"
            value={formData.fullName}
            onChangeText={(text) => setFormData({ ...formData, fullName: text })}
            placeholder="Priya Sharma"
          />
          <Input
            label="Email Address"
            value={formData.email}
            onChangeText={(text) => setFormData({ ...formData, email: text })}
            placeholder="priya@example.com"
            keyboardType="email-address"
          />
          <Input
            label="Phone Number"
            value={formData.phone}
            onChangeText={(text) => setFormData({ ...formData, phone: text })}
            placeholder="+91 98765 43210"
            keyboardType="phone-pad"
          />
          <Input
            label="Password"
            value={formData.password}
            onChangeText={(text) => setFormData({ ...formData, password: text })}
            placeholder="••••••••"
            secureTextEntry
          />
          <Input
            label="Confirm Password"
            value={formData.confirmPassword}
            onChangeText={(text) => setFormData({ ...formData, confirmPassword: text })}
            placeholder="••••••••"
            secureTextEntry
          />

          <View style={{ marginTop: 16 }}>
            <Button
              title={isLoading ? 'Creating Account...' : 'Create Protected Account'}
              onPress={handleSignup}
              disabled={isLoading}
            />
          </View>
        </View>

        <View style={{ marginTop: 24, alignItems: 'center' }}>
          <Text style={{ color: '#829AB1', fontSize: 14 }}>
            Already have an account?{' '}
            <Text
              onPress={() => router.push('/(auth)/login')}
              style={{ color: '#2F80ED', fontWeight: '700' }}
            >
              Sign In
            </Text>
          </Text>
        </View>
      </ScrollView>
    </View>
  );
}
