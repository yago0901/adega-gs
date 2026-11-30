"use client";

import { useState, type ComponentProps } from "react";
import {
  centsToDecimalString,
  decimalStringToCents,
} from "@/lib/currency";
import { CurrencyInput } from "@/components/ui/currency-input";

type CurrencyFormFieldProps = Omit<
  ComponentProps<typeof CurrencyInput>,
  "value" | "onValueChange"
> & {
  name: string;
  defaultValue?: string | number | null;
};

function CurrencyFormField({
  name,
  defaultValue,
  allowZero = false,
  ...props
}: CurrencyFormFieldProps) {
  const [cents, setCents] = useState<number | null>(() => {
    if (defaultValue == null || defaultValue === "") {
      return allowZero ? 0 : null;
    }

    if (typeof defaultValue === "number") {
      return Number.isFinite(defaultValue)
        ? Math.round(defaultValue * 100)
        : null;
    }

    return decimalStringToCents(String(defaultValue));
  });

  const hiddenValue =
    cents == null ? "" : centsToDecimalString(cents);

  return (
    <>
      <input type="hidden" name={name} value={hiddenValue} />
      <CurrencyInput
        {...props}
        allowZero={allowZero}
        value={cents}
        onValueChange={setCents}
      />
    </>
  );
}

export { CurrencyFormField };
