import { View, Text, Modal, TouchableOpacity } from 'react-native';
import { useState } from 'react';
import {
  AudioModule,
  RecordingPresets,
  setAudioModeAsync,
  useAudioRecorder,
} from 'expo-audio';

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
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);

  const startRecording = async () => {
    setError('');
    const { granted } = await AudioModule.requestRecordingPermissionsAsync();
    if (!granted) {
      setError('Microphone access is needed for voice logging.');
      return;
    }

    await setAudioModeAsync({
      allowsRecording: true,
      playsInSilentMode: true,
    });

    await recorder.prepareToRecordAsync();
    recorder.record();
    setState('recording');
  };

  const stopRecording = async () => {
    await recorder.stop();
    const recordingUri = recorder.uri;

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
    if (state === 'recording') {
      recorder.stop();
    }
    setState('idle');
    setError('');
    setUri(null);
    onClose();
  };

  const actionLabel = state === 'done' ? 'Use Recording' : state === 'recording' ? 'Stop' : 'Start Recording';
  const actionHandler = state === 'done' ? handleSubmit : state === 'recording' ? stopRecording : startRecording;

  return (
    <Modal visible={visible} transparent animationType="fade">
      <View className="flex-1 bg-black/50 justify-center items-center">
        <View className="bg-white rounded-[20px] p-8 w-4/5">
          <Text className="text-lg font-prata text-remetra-text-primary mb-4 text-center">
            Voice Food Log
          </Text>

          <View className="items-center py-6">
            {state === 'idle' && (
              <Text className="text-sm font-figtree text-remetra-text-secondary text-center">
                Tap below to start recording.{'\n'}Describe what you ate.
              </Text>
            )}
            {state === 'recording' && (
              <View className="items-center">
                <View className="w-4 h-4 rounded-full bg-remetra-rose mb-3" />
                <Text className="text-sm font-figtree text-remetra-text-secondary">
                  Recording...
                </Text>
              </View>
            )}
            {state === 'done' && (
              <Text className="text-sm font-figtree text-remetra-text-secondary text-center">
                Recording captured.{'\n'}Tap {'"'}Use Recording{'"'} to continue.
              </Text>
            )}
          </View>

          {error ? <Text className="text-remetra-rose text-sm font-figtree mt-2 mb-1">{error}</Text> : null}

          <View className="mt-5 gap-3">
            <TouchableOpacity
              onPress={actionHandler}
              className="rounded-full h-[54px] items-center justify-center"
              style={{ backgroundColor: '#2a1f1a' }}
            >
              <Text className="text-base font-figtree-semibold text-white">{actionLabel}</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={handleClose} className="items-center py-2">
              <Text className="text-sm font-figtree text-remetra-text-secondary">Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}
