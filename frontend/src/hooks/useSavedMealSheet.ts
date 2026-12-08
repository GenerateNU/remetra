import { useEffect, useRef, useState } from 'react';
import { useIsFocused } from '@react-navigation/native';

import { useAppNavigation } from '../navigation/hooks';
import { useBankStore } from '../store/bankStore';
import type { SavedMealDraft } from '../components/LogSavedMeal';
import type { FoodItem } from '../types/logs';

type ScannedFood = { name: string; ingredients: string[] };

/**
 * State for the LogSavedMeal sheet, shared by every screen that re-logs a saved meal.
 *
 * Scan closes the sheet, opens the barcode scanner, and reopens the sheet with the draft it had and the scanned
 * food added as an extra. A scan the sheet didn't start goes to onOtherScan, so a screen with its own Scan button
 * can still handle it.
 */
export function useSavedMealSheet(onOtherScan?: (scanned: ScannedFood) => void) {
  const navigation = useAppNavigation();
  const isFocused = useIsFocused();
  const scannedFood = useBankStore((s) => s.scannedFood);
  const setScannedFood = useBankStore((s) => s.setScannedFood);

  const [food, setFood] = useState<FoodItem | null>(null);
  const [draft, setDraft] = useState<SavedMealDraft | undefined>(undefined);
  const pendingScan = useRef<{ food: FoodItem; draft: SavedMealDraft } | null>(null);
  const otherScan = useRef(onOtherScan);
  // Kept current without making the scan effect rerun on every render; runs before the effect below
  useEffect(() => {
    otherScan.current = onOtherScan;
  });

  // BarcodeScanner puts its result in the bank store and goes back
  useEffect(() => {
    if (!isFocused) return;

    const pending = pendingScan.current;
    if (pending) {
      pendingScan.current = null;
      const name = scannedFood?.name.trim();
      setScannedFood(null);
      setDraft(
        name
          ? {
              ...pending.draft,
              customExtras: [...pending.draft.customExtras, name],
              selectedExtras: [...pending.draft.selectedExtras, name],
            }
          : pending.draft
      );
      setFood(pending.food);
      return;
    }

    if (scannedFood && otherScan.current) {
      setScannedFood(null);
      otherScan.current(scannedFood);
    }
  }, [isFocused, scannedFood, setScannedFood]);

  const open = (meal: FoodItem) => {
    setDraft(undefined);
    setFood(meal);
  };

  const close = () => setFood(null);

  const scan = (current: SavedMealDraft) => {
    if (!food) return;
    pendingScan.current = { food, draft: current };
    setFood(null);
    // Let the sheet's Modal finish closing before the scanner opens
    setTimeout(() => navigation.navigate('BarcodeScanner', { returnTo: 'screen' }), 300);
  };

  return { food, draft, open, close, scan };
}
