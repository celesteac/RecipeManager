import { useEffect, useRef } from 'react';
import { Platform, type ViewInstance } from 'react-native';

/**
 * Closes a popover (dropdown list, menu, suggestions) when you press
 * anywhere outside it, or press Escape. Put the returned ref on a View that
 * wraps both the button that opens it and the popover itself. Web only;
 * on phones the popovers close when you pick something.
 */
export function useDismiss(open: boolean, onClose: () => void) {
  const ref = useRef<ViewInstance>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!open || Platform.OS !== 'web') return;
    const node = ref.current as unknown as HTMLElement | null;
    const onDown = (e: PointerEvent) => {
      if (node && !node.contains(e.target as Node)) close.current();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close.current();
    };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);
  return ref;
}
