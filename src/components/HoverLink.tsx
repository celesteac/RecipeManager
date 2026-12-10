import { Link, type Href } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';

type Props = {
  href: Href;
  style: (state: { hovered: boolean; pressed: boolean }) => StyleProp<ViewStyle>;
  children: ReactNode | ((state: { hovered: boolean; pressed: boolean }) => ReactNode);
  'aria-label'?: string;
};

/**
 * A pressable link with hover styles. Renders a real <a href> on web (so
 * middle-click and "open in new tab" work) and a Pressable on native.
 *
 * `Link asChild` can't take Pressable's function-style prop, so hover and
 * press state are tracked here and passed down as a plain style.
 */
export function HoverLink({ href, style, children, ...rest }: Props) {
  const [hovered, setHovered] = useState(false);
  const [pressed, setPressed] = useState(false);
  return (
    <Link href={href} asChild>
      <Pressable
        {...rest}
        onHoverIn={() => setHovered(true)}
        onHoverOut={() => setHovered(false)}
        onPressIn={() => setPressed(true)}
        onPressOut={() => setPressed(false)}
        style={StyleSheet.flatten(style({ hovered, pressed }))}
      >
        {typeof children === 'function' ? children({ hovered, pressed }) : children}
      </Pressable>
    </Link>
  );
}
