import { useEffect } from 'react';
import { useBankStore } from '../store/bankStore';
import { useUIStore } from '../store/uiStore';

/**
 * A finished barcode scan opens the food log, whichever tab started it. The food form picks the
 * scanned food up from the bank store and clears it.
 */
export function useOpenLogOnScan() {
  const scannedFood = useBankStore((s) => s.scannedFood);
  const openLogModal = useUIStore((s) => s.openLogModal);

  useEffect(() => {
    if (scannedFood) openLogModal('food');
  }, [scannedFood, openLogModal]);
}
