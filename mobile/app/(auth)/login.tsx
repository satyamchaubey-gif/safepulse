import React, { useState } from 'react';
import { View, Text, ScrollView, Alert, TouchableOpacity } from 'react-native';
import { useRouter } from 'expo-router';
import { Button } from '../../src/components/Button';
import { Input } from '../../src/components/Input';
import api from '../../src/services/api';
import { useAuthStore } from '../../src/store/useAuthStore';
import { safeStorage } from '../../src/utils/storage';

export default function LoginScreen() {
  const router = useRouter();
  const setAuth = useAuthStore((state) => state.setAuth);
  const [identifier, setIdentifier] = useState('priya@safepulse.org');
  const [password, setPassword] = useState('password123');
  const [isLoading, setIsLoading] = useState(false);

  const handleLogin = async (overrideEmail?: string, overridePass?: string) => {
    const loginEmail = overrideEmail || identifier;
    const loginPass = overridePass || password;

    if (!loginEmail || !loginPass) {
      Alert.alert('Error', 'Please enter email and password');
      return;
    }

    setIsLoading(true);
    try {
      const response = await api.post('/auth/login', {
        identifier: loginEmail,
        password: loginPass,
      });
      const { accessToken, refreshToken, user } = response.data;

      await safeStorage.setItem('accessToken', accessToken);
      await safeStorage.setItem('refreshToken', refreshToken);
      await setAuth(user);

      router.replace('/(tabs)');
    } catch (error: any) {
      const message = error.response?.data?.message || 'Login failed. Please check credentials.';
      Alert.alert('Login Error', message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleQuickDemoLogin = () => {
    setIdentifier('priya@safepulse.org');
    setPassword('password123');
    handleLogin('priya@safepulse.org', 'password123');
  };

  return (
    <View style={{ flex: 1, backgroundColor: '#071B2E' }}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 24, paddingVertical: 48 }}>
        
        {/* Header */}
        <View style={{ marginBottom: 28, marginTop: 20 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 }}>
            <Text style={{ fontSize: 34 }}>🛡️</Text>
            <Text style={{ fontSize: 32, fontWeight: '900', color: '#FFFFFF', letterSpacing: -0.5 }}>
              SafePulse
            </Text>
          </View>
          <Text style={{ fontSize: 24, fontWeight: '800', color: '#DDEEFF', marginBottom: 4 }}>
            Welcome Back
          </Text>
          <Text style={{ fontSize: 14, color: '#829AB1', lineHeight: 20 }}>
            Personal emergency response & guardian network for women's safety.
          </Text>
        </View>

        {/* 1-Click Demo Shortcut */}
        <View
          style={{
            backgroundColor: '#102A43',
            borderWidth: 1.5,
            borderColor: '#2F80ED',
            borderRadius: 18,
            padding: 18,
            marginBottom: 24,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
            <Text style={{ fontSize: 12, fontWeight: '800', color: '#2F80ED', letterSpacing: 1 }}>
              INNOVATION LAB DEMO
            </Text>
            <View style={{ backgroundColor: '#21B6A8', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10 }}>
              <Text style={{ color: '#071B2E', fontSize: 10, fontWeight: '900' }}>READY</Text>
            </View>
          </View>
          <Text style={{ fontSize: 13, color: '#9EB6C9', marginBottom: 12 }}>
            Instant login with preloaded demo profile (Priya Sharma) and 4 emergency contacts.
          </Text>
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={handleQuickDemoLogin}
            disabled={isLoading}
            style={{
              backgroundColor: '#2F80ED',
              paddingVertical: 14,
              borderRadius: 12,
              alignItems: 'center',
            }}
          >
            <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 15 }}>
              ⚡ 1-Click Demo Login (Priya Sharma)
            </Text>
          </TouchableOpacity>
        </View>

        {/* Manual Login */}
        <View style={{ flex: 1 }}>
          <Input
            label="Email or Phone"
            value={identifier}
            onChangeText={setIdentifier}
            placeholder="priya@safepulse.org"
            keyboardType="email-address"
          />
          <Input
            label="Password"
            value={password}
            onChangeText={setPassword}
            placeholder="••••••••"
            secureTextEntry
          />

          <View style={{ marginTop: 12 }}>
            <Button
              title={isLoading ? 'Signing in...' : 'Sign In'}
              onPress={() => handleLogin()}
              disabled={isLoading}
            />
          </View>
        </View>

        <View style={{ marginTop: 24, alignItems: 'center' }}>
          <Text style={{ color: '#829AB1', fontSize: 14 }}>
            Don't have an account?{' '}
            <Text
              onPress={() => router.push('/(auth)/signup')}
              style={{ color: '#21B6A8', fontWeight: '700' }}
            >
              Sign Up
            </Text>
          </Text>
        </View>
      </ScrollView>
    </View>
  );
}
