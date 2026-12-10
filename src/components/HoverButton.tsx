import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';

type Props = {
  onPress: () => void;
  disabled?: boolean;
  /** Accessible name, for buttons that show only an icon. */
  label?: string;
  style: (state: { hovered: boolean; pressed: boolean }) => StyleProp<ViewStyle>;
  children: ReactNode;
};

/** A Pressable button with hover styles (the button twin of HoverLink). */
export function HoverButton({ onPress, disabled, label, style, children }: Props) {
  const [hovered, setHovered] = useState(false);
  const [pressed, setPressed] = useState(false);
  return (
    <Pressable
      role="button"
      aria-label={label}
      aria-disabled={disabled}
      onPress={onPress}
      disabled={disabled}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      style={StyleSheet.flatten(style({ hovered, pressed }))}
    >
      {children}
    </Pressable>
  );
}
