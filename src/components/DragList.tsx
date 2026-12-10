import { useRef, useState, type ReactNode } from 'react';
import { Animated, PanResponder, Platform, StyleSheet, View, type PanResponderInstance } from 'react-native';

import { colors } from '@/theme';
import { Icon } from './Icon';


/**
 * A vertical list whose rows can be dragged into a new order by a grip handle.
 * Works with touch and mouse (PanResponder), on web and native.
 *
 * renderItem gets the grip handle to place in the row; the row moves with the
 * pointer and the rows it passes slide out of the way. onMove(from, to) runs
 * once, on release.
 */
export function DragList<T>({
  items,
  keyOf,
  gap,
  onMove,
  renderItem,
}: {
  items: T[];
  keyOf: (item: T) => string;
  gap: number;
  onMove: (from: number, to: number) => void;
  renderItem: (item: T, index: number, handle: ReactNode) => ReactNode;
}) {
  // Row heights. Positions are worked out from these in the current order,
  // because on web onLayout only fires when a row's size changes, not when it moves.
  const heights = useRef(new Map<string, number>());
  const responders = useRef(new Map<string, PanResponderInstance>());
  const dy = useRef(new Animated.Value(0)).current;
  const [drag, setDrag] = useState<{ from: number; to: number } | null>(null);

  // Handlers live as long as the row, so they read the latest list from refs.
  const latest = useRef({ items, keyOf, onMove });
  latest.current = { items, keyOf, onMove };
  const dragRef = useRef<{ from: number; to: number } | null>(null);
  const gapRef = useRef(gap);
  gapRef.current = gap;

  /** Where the dragged row would land, from how far it has moved. */
  const targetIndex = (from: number, moved: number) => {
    const { items, keyOf } = latest.current;
    const tops: number[] = [];
    let y = 0;
    for (const it of items) {
      tops.push(y);
      y += (heights.current.get(keyOf(it)) ?? 0) + gapRef.current;
    }
    const mid = (i: number) => tops[i] + (heights.current.get(keyOf(items[i])) ?? 0) / 2;
    const center = mid(from) + moved;
    let to = 0;
    items.forEach((_, i) => {
      if (i !== from && mid(i) < center) to++;
    });
    return to;
  };

  const responderFor = (key: string) => {
    let r = responders.current.get(key);
    if (r) return r;
    const finish = (commit: boolean) => {
      const d = dragRef.current;
      dragRef.current = null;
      dy.setValue(0);
      setDrag(null);
      if (Platform.OS === 'web') document.body.style.userSelect = '';
      if (commit && d && d.from !== d.to) latest.current.onMove(d.from, d.to);
    };
    r = PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onStartShouldSetPanResponderCapture: () => true,
      onMoveShouldSetPanResponderCapture: () => true,
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => true,
      onPanResponderGrant: () => {
        const from = latest.current.items.findIndex((it) => latest.current.keyOf(it) === key);
        if (from < 0) return;
        if (Platform.OS === 'web') document.body.style.userSelect = 'none';
        dragRef.current = { from, to: from };
        setDrag({ from, to: from });
      },
      onPanResponderMove: (_, g) => {
        const d = dragRef.current;
        if (!d) return;
        dy.setValue(g.dy);
        const to = targetIndex(d.from, g.dy);
        if (to !== d.to) {
          dragRef.current = { from: d.from, to };
          setDrag({ from: d.from, to });
        }
      },
      onPanResponderRelease: () => finish(true),
      onPanResponderTerminate: () => finish(false),
    });
    responders.current.set(key, r);
    return r;
  };

  // How far the dragged row reaches, so the rows it passes can make room.
  const room = drag ? (heights.current.get(keyOf(items[drag.from])) ?? 0) + gap : 0;

  return (
    <View style={{ gap }}>
      {items.map((item, i) => {
        const key = keyOf(item);
        const isDragged = drag?.from === i;
        let shift = 0;
        if (drag && !isDragged) {
          if (drag.from < drag.to && i > drag.from && i <= drag.to) shift = -room;
          if (drag.to < drag.from && i >= drag.to && i < drag.from) shift = room;
        }
        const handle = (
          <View
            {...responderFor(key).panHandlers}
            aria-label="Drag to reorder"
            style={[styles.handle, Platform.OS === 'web' && ({ cursor: isDragged ? 'grabbing' : 'grab', touchAction: 'none' } as object)]}
          >
            <Icon name="grip" size={16} color={isDragged ? colors.primary : colors.textMuted} />
          </View>
        );
        return (
          <Animated.View
            key={key}
            onLayout={(e) => heights.current.set(key, e.nativeEvent.layout.height)}
            style={[
              isDragged
                ? [styles.dragged, { transform: [{ translateY: dy }] }]
                : { transform: [{ translateY: shift }] },
            ]}
          >
            {renderItem(item, i, handle)}
          </Animated.View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  handle: { width: 22, height: 34, alignItems: 'center', justifyContent: 'center', borderRadius: 6 },
  dragged: {
    zIndex: 10,
    backgroundColor: colors.surface,
    borderRadius: 8,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
});
