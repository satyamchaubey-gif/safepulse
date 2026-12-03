import { Stack } from 'expo-router';

export default function EmergencyLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="sos" options={{ headerShown: false }} />
      <Stack.Screen name="active" options={{ headerShown: false }} />
    </Stack>
  );
}
