import React from 'react';
import {
  requireNativeComponent,
  ViewStyle,
  StyleProp,
  NativeSyntheticEvent,
} from 'react-native';

export interface GestureEvent {
  gesture: string;
  confidence: number;
  action: 'play' | 'pause' | 'next' | 'previous' | 'volumeUp' | 'volumeDown' | 'toggle' | 'none';
  landmarks?: Array<{ x: number; y: number; z: number }>;
}

interface CameraGestureViewProps {
  style?: StyleProp<ViewStyle>;
  onGestureDetected?: (event: NativeSyntheticEvent<GestureEvent>) => void;
}

const NativeCameraGestureView = requireNativeComponent<CameraGestureViewProps>('CameraGestureView');

export const CameraGestureView: React.FC<CameraGestureViewProps> = ({
  style,
  onGestureDetected,
}) => {
  return (
    <NativeCameraGestureView
      style={style}
      onGestureDetected={onGestureDetected}
    />
  );
};

export default CameraGestureView;
