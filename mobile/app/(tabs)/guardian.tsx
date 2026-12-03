import React, { useState, useEffect } from 'react';
import { View, Text, ScrollView, Alert, Modal } from 'react-native';
import { styled } from 'nativewind';
import { Button } from '../../src/components/Button';
import { Input } from '../../src/components/Input';
import api from '../../src/services/api';

const StyledView = styled(View);
const StyledText = styled(Text);
const StyledTouchableOpacity = styled(TouchableOpacity);
import { TouchableOpacity } from 'react-native';

export default function GuardianScreen() {
  const [children, setChildren] = useState([]);
  const [isModalVisible, setIsModalVisible] = useState(false);
  const [childId, setChildId] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    fetchChildren();
  }, []);

  const fetchChildren = async () => {
    try {
      const response = await api.get('/guardian/children');
      setChildren(response.data);
    } catch (error) {
      console.error('Error fetching children:', error);
    }
  };

  const handleInviteChild = async () => {
    if (!childId) {
      Alert.alert('Error', 'Child ID is required');
      return;
    }

    setIsLoading(true);
    try {
      await api.post('/guardian/children/request', { childId });
      setIsModalVisible(false);
      setChildId('');
      Alert.alert('Success', 'Invitation sent to child');
    } catch (error) {
      Alert.alert('Error', 'Failed to send invitation');
    } finally {
      setIsLoading(false);
    }
  };

  const handleRemoveChild = async (id: string) => {
    try {
      await api.delete(`/guardian/children/${id}`);
      fetchChildren();
    } catch (error) {
      Alert.alert('Error', 'Failed to remove child');
    }
  };

  return (
    <StyledView className="flex-1 bg-neutral-50">
      <ScrollView className="px-6 py-12">
        <StyledView className="mb-8">
          <StyledText className="text-4xl font-bold text-neutral-900">Guardian Circle</StyledText>
          <StyledText className="text-neutral-500 text-lg">Manage the children you are protecting</StyledText>
        </StyledView>

        <StyledView className="gap-4 mb-8">
          {children.map((rel: any) => (
            <StyledView key={rel.id} className="bg-white p-4 rounded-2xl shadow-sm border border-neutral-100 flex-row justify-between items-center">
              <StyledView>
                <StyledText className="text-lg font-bold text-neutral-900">{rel.child.profile?.fullName || 'Unknown Child'}</StyledText>
                <StyledText className="text-neutral-500">{rel.child.email}</StyledText>
              </StyledView>
              <StyledTouchableOpacity onPress={() => handleRemoveChild(rel.id)} className="p-2">
                <StyledText className="text-emergency font-medium">Remove</StyledText>
              </StyledTouchableOpacity>
            </StyledView>
          ))}
          {children.length === 0 && (
            <StyledView className="items-center py-12">
              <StyledText className="text-neutral-400 italic">No linked children found</StyledText>
            </StyledView>
          )}
        </StyledView>

        <Button
          title="Invite a Child"
          onPress={() => setIsModalVisible(true)}
          variant="primary"
        />

        <Modal visible={isModalVisible} animationType="slide" transparent>
          <StyledView className="flex-1 justify-end bg-black/50">
            <StyledView className="bg-white p-6 rounded-t-3xl">
              <StyledText className="text-2xl font-bold text-neutral-900 mb-4">Invite Child</StyledText>
              <Input
                label="Child User ID"
                value={childId}
                onChangeText={setChildId}
                placeholder="Enter the child's unique ID"
              />

              <StyledView className="flex-row gap-3 mt-6">
                <Button
                  title="Cancel"
                  onPress={() => setIsModalVisible(false)}
                  variant="secondary"
                  className="flex-1"
                />
                <Button
                  title={isLoading ? 'Sending...' : 'Send Invitation'}
                  onPress={handleInviteChild}
                  disabled={isLoading}
                  className="flex-1"
                />
              </StyledView>
            </StyledView>
          </StyledView>
        </Modal>
      </ScrollView>
    </StyledView>
  );
}
