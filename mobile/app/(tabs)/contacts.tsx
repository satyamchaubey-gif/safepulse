import React, { useState, useEffect } from 'react';
import { View, Text, ScrollView, Alert, Modal, TouchableOpacity, Linking, ActivityIndicator } from 'react-native';
import { Button } from '../../src/components/Button';
import { Input } from '../../src/components/Input';
import api from '../../src/services/api';

export default function ContactsScreen() {
  const [contacts, setContacts] = useState<any[]>([]);
  const [isModalVisible, setIsModalVisible] = useState(false);
  const [isTestingAlert, setIsTestingAlert] = useState(false);
  const [newContact, setNewContact] = useState({
    name: '',
    phone: '',
    relationship: 'Family',
    email: '',
    priority: 1,
    notificationPreference: 'SMS',
  });
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    fetchContacts();
  }, []);

  const fetchContacts = async () => {
    try {
      const response = await api.get('/contacts');
      setContacts(response.data);
    } catch (error) {
      console.error('Error fetching contacts:', error);
    }
  };

  const handleAddContact = async () => {
    if (!newContact.name || !newContact.phone) {
      Alert.alert('Error', 'Name and phone number are required');
      return;
    }

    setIsLoading(true);
    try {
      await api.post('/contacts', newContact);
      setIsModalVisible(false);
      setNewContact({
        name: '',
        phone: '',
        relationship: 'Family',
        email: '',
        priority: 1,
        notificationPreference: 'SMS',
      });
      fetchContacts();
    } catch (error) {
      Alert.alert('Error', 'Failed to add contact');
    } finally {
      setIsLoading(false);
    }
  };

  const handleDeleteContact = (id: string, name: string) => {
    Alert.alert(
      'Remove Contact',
      `Are you sure you want to remove ${name} from your emergency trusted circle?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: async () => {
            try {
              await api.delete(`/contacts/${id}`);
              fetchContacts();
            } catch (error) {
              Alert.alert('Error', 'Failed to delete contact');
            }
          },
        },
      ]
    );
  };

  const handleSendTestAlert = async () => {
    setIsTestingAlert(true);
    try {
      const res = await api.post('/emergency/test-alert', {});
      Alert.alert(
        '🔔 Test Alert Dispatched!',
        `Successfully sent simulated emergency alerts to ${res.data.contactsCount} contacts in your circle via SMS & Push notification.`
      );
    } catch (error) {
      Alert.alert('Error', 'Failed to dispatch test alerts');
    } finally {
      setIsTestingAlert(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: '#071B2E' }}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 56, paddingBottom: 40 }}>
        
        {/* Header */}
        <View style={{ marginBottom: 24 }}>
          <Text style={{ fontSize: 13, fontWeight: '700', color: '#2F80ED', letterSpacing: 1, textTransform: 'uppercase' }}>
            TRUSTED GUARDIAN NETWORK
          </Text>
          <Text style={{ fontSize: 28, fontWeight: '800', color: '#FFFFFF', marginTop: 2 }}>
            Emergency Circle
          </Text>
          <Text style={{ fontSize: 14, color: '#9EB6C9', marginTop: 4 }}>
            Parents, family & security who are alerted instantly during panic situations.
          </Text>
        </View>

        {/* Test Alert Showcase Button */}
        <TouchableOpacity
          onPress={handleSendTestAlert}
          disabled={isTestingAlert}
          style={{
            backgroundColor: '#102A43',
            borderWidth: 1,
            borderColor: '#2F80ED',
            borderRadius: 16,
            padding: 16,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 20,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Text style={{ fontSize: 24 }}>🔔</Text>
            <View>
              <Text style={{ color: '#FFFFFF', fontSize: 15, fontWeight: '700' }}>
                Test Notification Pipeline
              </Text>
              <Text style={{ color: '#829AB1', fontSize: 12, marginTop: 2 }}>
                Simulate emergency broadcast to all {contacts.length} contacts
              </Text>
            </View>
          </View>
          {isTestingAlert ? (
            <ActivityIndicator size="small" color="#2F80ED" />
          ) : (
            <View style={{ backgroundColor: '#2F80ED', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 }}>
              <Text style={{ color: '#FFF', fontSize: 12, fontWeight: '700' }}>TEST</Text>
            </View>
          )}
        </TouchableOpacity>

        {/* Contact List */}
        <View style={{ gap: 12, marginBottom: 24 }}>
          {contacts.map((contact: any) => (
            <View
              key={contact.id}
              style={{
                backgroundColor: '#0B2238',
                borderRadius: 18,
                padding: 16,
                borderWidth: 1,
                borderColor: '#1A3854',
              }}
            >
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                    <Text style={{ fontSize: 17, fontWeight: '800', color: '#FFFFFF' }}>
                      {contact.name}
                    </Text>
                    {contact.priority === 1 && (
                      <View style={{ backgroundColor: '#E84545', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 }}>
                        <Text style={{ color: '#FFF', fontSize: 10, fontWeight: '800' }}>PRIORITY 1</Text>
                      </View>
                    )}
                  </View>

                  <Text style={{ color: '#21B6A8', fontSize: 13, fontWeight: '600' }}>
                    {contact.relationship}
                  </Text>
                  <Text style={{ color: '#9EB6C9', fontSize: 13, marginTop: 4 }}>
                    📞 {contact.phone} {contact.email ? `• ✉️ ${contact.email}` : ''}
                  </Text>
                </View>

                {/* Actions */}
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <TouchableOpacity
                    onPress={() => Linking.openURL(`tel:${contact.phone}`)}
                    style={{
                      backgroundColor: '#102A43',
                      width: 36,
                      height: 36,
                      borderRadius: 18,
                      alignItems: 'center',
                      justifyContent: 'center',
                      borderWidth: 1,
                      borderColor: '#2F80ED',
                    }}
                  >
                    <Text style={{ fontSize: 16 }}>📞</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={() => handleDeleteContact(contact.id, contact.name)}
                    style={{
                      backgroundColor: '#102A43',
                      width: 36,
                      height: 36,
                      borderRadius: 18,
                      alignItems: 'center',
                      justifyContent: 'center',
                      borderWidth: 1,
                      borderColor: '#E84545',
                    }}
                  >
                    <Text style={{ fontSize: 14 }}>🗑️</Text>
                  </TouchableOpacity>
                </View>
              </View>

              <View style={{ marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: '#1A3854', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={{ color: '#829AB1', fontSize: 12 }}>
                  Notification: <Text style={{ color: '#DDEEFF', fontWeight: '600' }}>{contact.notificationPreference || 'SMS'}</Text>
                </Text>
                <Text style={{ color: '#21B6A8', fontSize: 12, fontWeight: '700' }}>
                  ● Verified Ready
                </Text>
              </View>
            </View>
          ))}

          {contacts.length === 0 && (
            <View style={{ alignItems: 'center', paddingVertical: 40, backgroundColor: '#0B2238', borderRadius: 18, borderWidth: 1, borderColor: '#1A3854' }}>
              <Text style={{ fontSize: 32, marginBottom: 8 }}>👥</Text>
              <Text style={{ color: '#829AB1', fontSize: 15, fontWeight: '600' }}>No emergency contacts added</Text>
              <Text style={{ color: '#536579', fontSize: 13, marginTop: 4 }}>Add parents or trusted friends below</Text>
            </View>
          )}
        </View>

        {/* Add Contact Button */}
        <TouchableOpacity
          onPress={() => setIsModalVisible(true)}
          style={{
            backgroundColor: '#2F80ED',
            paddingVertical: 16,
            borderRadius: 16,
            alignItems: 'center',
            shadowColor: '#2F80ED',
            shadowOffset: { width: 0, height: 4 },
            shadowOpacity: 0.3,
            shadowRadius: 8,
          }}
        >
          <Text style={{ color: '#FFFFFF', fontSize: 16, fontWeight: '800' }}>
            + Add Trusted Contact / Parent
          </Text>
        </TouchableOpacity>

        {/* Add Contact Modal */}
        <Modal visible={isModalVisible} animationType="slide" transparent>
          <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.7)' }}>
            <View style={{ backgroundColor: '#0B2238', padding: 24, borderTopLeftRadius: 28, borderTopRightRadius: 28, borderWidth: 1, borderColor: '#1A3854' }}>
              
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
                <Text style={{ fontSize: 20, fontWeight: '800', color: '#FFFFFF' }}>
                  Add Trusted Contact
                </Text>
                <TouchableOpacity onPress={() => setIsModalVisible(false)}>
                  <Text style={{ color: '#829AB1', fontSize: 20, fontWeight: '700' }}>✕</Text>
                </TouchableOpacity>
              </View>

              <Input
                label="Full Name"
                value={newContact.name}
                onChangeText={(text) => setNewContact({ ...newContact, name: text })}
                placeholder="e.g. Mom (Sunita Sharma)"
              />
              <Input
                label="Phone Number"
                value={newContact.phone}
                onChangeText={(text) => setNewContact({ ...newContact, phone: text })}
                placeholder="+91 98765 43210"
                keyboardType="phone-pad"
              />
              <Input
                label="Relationship (e.g. Mother, Father, Roommate, PCR)"
                value={newContact.relationship}
                onChangeText={(text) => setNewContact({ ...newContact, relationship: text })}
                placeholder="Mother"
              />
              <Input
                label="Email (Optional)"
                value={newContact.email}
                onChangeText={(text) => setNewContact({ ...newContact, email: text })}
                placeholder="mom@family.org"
                keyboardType="email-address"
              />

              <View style={{ flexDirection: 'row', gap: 12, marginTop: 20 }}>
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
                  onPress={handleAddContact}
                  disabled={isLoading}
                  style={{
                    flex: 1,
                    backgroundColor: '#2F80ED',
                    paddingVertical: 14,
                    borderRadius: 12,
                    alignItems: 'center',
                  }}
                >
                  <Text style={{ color: '#FFFFFF', fontWeight: '800' }}>
                    {isLoading ? 'Saving...' : 'Add Contact'}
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
