const SELECTED_CASH_REGISTER_STORAGE_KEY = "adega-gs.selected-cash-register";
const SELECTED_CASH_REGISTER_EVENT = "adega-gs:selected-cash-register";

export function subscribeSelectedCashRegister(onChange: () => void) {
  if (typeof window === "undefined") return () => {};

  const handleStorage = (event: StorageEvent) => {
    if (event.key === SELECTED_CASH_REGISTER_STORAGE_KEY) onChange();
  };

  window.addEventListener("storage", handleStorage);
  window.addEventListener(SELECTED_CASH_REGISTER_EVENT, onChange);

  return () => {
    window.removeEventListener("storage", handleStorage);
    window.removeEventListener(SELECTED_CASH_REGISTER_EVENT, onChange);
  };
}

export function getSelectedCashRegisterId(): string | null {
  if (typeof window === "undefined") return null;

  try {
    return window.localStorage.getItem(SELECTED_CASH_REGISTER_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function getSelectedCashRegisterServerSnapshot(): string | null {
  return null;
}

export function setSelectedCashRegisterId(cashRegisterId: string | null) {
  try {
    if (cashRegisterId) {
      window.localStorage.setItem(
        SELECTED_CASH_REGISTER_STORAGE_KEY,
        cashRegisterId,
      );
    } else {
      window.localStorage.removeItem(SELECTED_CASH_REGISTER_STORAGE_KEY);
    }
  } finally {
    window.dispatchEvent(new Event(SELECTED_CASH_REGISTER_EVENT));
  }
}
