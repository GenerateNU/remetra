import { View, Text, TouchableOpacity } from 'react-native';
import { useState, useRef } from 'react';
import { Audio } from 'expo-av';
import { BaseAddModal } from './BaseAddModal';

interface Props {
  visible: boolean;
  onClose: () => void;
  onRecordingComplete: (uri: string) => void;
}

type RecordingState = 'idle' | 'recording' | 'done';

export function VoiceRecordingModal({ visible, onClose, onRecordingComplete }: Props) {
  const [state, setState] = useState<RecordingState>('idle');
  const [error, setError] = useState('');
  const [uri, setUri] = useState<string | null>(null);
  const recordingRef = useRef<Audio.Recording | null>(null);

  const startRecording = async () => {
    setError('');
    const { status } = await Audio.requestPermissionsAsync();
    if (status !== 'granted') {
      setError('Microphone access is needed for voice logging.');
      return;
    }

    await Audio.setAudioModeAsync({
      allowsRecordingIOS: true,
      playsInSilentModeIOS: true,
    });

    const { recording } = await Audio.Recording.createAsync(
      Audio.RecordingOptionsPresets.HIGH_QUALITY,
    );
    recordingRef.current = recording;
    setState('recording');
  };

  const stopRecording = async () => {
    const recording = recordingRef.current;
    if (!recording) return;

    await recording.stopAndUnloadAsync();
    const recordingUri = recording.getURI();
    recordingRef.current = null;

    if (!recordingUri) {
      setError('Recording failed. Please try again.');
      setState('idle');
      return;
    }

    setUri(recordingUri);
    setState('done');
  };

  const handleSubmit = () => {
    if (uri) {
      onRecordingComplete(uri);
      handleClose();
    }
  };

  const handleClose = () => {
    if (recordingRef.current) {
      recordingRef.current.stopAndUnloadAsync();
      recordingRef.current = null;
    }
    setState('idle');
    setError('');
    setUri(null);
    onClose();
  };

  return (
    <BaseAddModal
      visible={visible}
      onClose={handleClose}
      onAdd={state === 'done' ? handleSubmit : state === 'recording' ? stopRecording : startRecording}
      addLabel={state === 'done' ? 'Use Recording' : state === 'recording' ? 'Stop' : 'Start Recording'}
      error={error}
    >
      <Text className="text-lg font-light font-ptserif text-remetra-espresso/70 mb-4 text-center">
        Voice Food Log
      </Text>

      <View className="items-center py-6">
        {state === 'idle' && (
          <Text className="text-sm font-ptserif text-remetra-espresso/60 text-center">
            Tap below to start recording.{'\n'}Describe what you ate.
          </Text>
        )}
        {state === 'recording' && (
          <View className="items-center">
            <View className="w-4 h-4 rounded-full bg-remetra-rose mb-3" />
            <Text className="text-sm font-ptserif text-remetra-espresso/60">
              Recording...
            </Text>
          </View>
        )}
        {state === 'done' && (
          <Text className="text-sm font-ptserif text-remetra-espresso/60 text-center">
            Recording captured.{'\n'}Tap "Use Recording" to continue.
          </Text>
        )}
      </View>
    </BaseAddModal>
  );
}
