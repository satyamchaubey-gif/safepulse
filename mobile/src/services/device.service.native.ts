import api from './api';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';

export const registerDevice = async (userId: string) => {
  try {
    const deviceIdentifier = Device.osBuildId || 'safepulse-device-' + userId;
    const platform = Device.osName || 'react-native';

    let pushToken = null;
    try {
      const perm = await Notifications.getPermissionsAsync();
      if (perm.granted) {
        const tokenRes = await Notifications.getExpoPushTokenAsync();
        pushToken = tokenRes.data;
      }
    } catch (notifErr) {
      // Push notifications not supported or simulated
    }

    const response = await api.post('/devices/register', {
      deviceIdentifier,
      platform,
      pushToken,
    });

    return response.data;
  } catch (error) {
    return null;
  }
};
