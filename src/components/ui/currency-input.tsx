"use client";

import * as React from "react";
import { useLayoutEffect, useRef } from "react";
import { digitsToCents, formatCents } from "@/lib/currency";
import { cn } from "@/lib/utils";

type CurrencyInputProps = Omit<
  React.ComponentProps<"input">,
  "type" | "inputMode" | "value" | "defaultValue" | "onChange"
> & {
  value: number | null;
  onValueChange: (cents: number | null) => void;
  maxDigits?: number;
  allowZero?: boolean;
};

function countDigitsToRight(text: string, caret: number): number {
  let count = 0;

  for (let i = caret; i < text.length; i += 1) {
    if (/\d/.test(text[i]!)) {
      count += 1;
    }
  }

  return count;
}

function caretFromDigitsToRight(text: string, digitsToRight: number): number {
  if (digitsToRight <= 0) {
    return text.length;
  }

  let remaining = digitsToRight;

  for (let i = text.length - 1; i >= 0; i -= 1) {
    if (/\d/.test(text[i]!)) {
      remaining -= 1;

      if (remaining === 0) {
        return i;
      }
    }
  }

  return 0;
}

function CurrencyInput({
  value,
  onValueChange,
  maxDigits = 13,
  allowZero = false,
  className,
  onBlur,
  onKeyDown,
  ref,
  ...props
}: CurrencyInputProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const pendingCaretRef = useRef<number | null>(null);

  const displayValue = value == null ? "" : formatCents(value);

  useLayoutEffect(() => {
    const input = inputRef.current;
    const caret = pendingCaretRef.current;

    if (!input || caret == null) {
      return;
    }

    input.setSelectionRange(caret, caret);
    pendingCaretRef.current = null;
  }, [displayValue]);

  function setRefs(node: HTMLInputElement | null) {
    inputRef.current = node;

    if (typeof ref === "function") {
      ref(node);
    } else if (ref) {
      ref.current = node;
    }
  }

  function handleChange(event: React.ChangeEvent<HTMLInputElement>) {
    const input = event.target;
    const caret = input.selectionStart ?? input.value.length;
    const digitsToRight = countDigitsToRight(input.value, caret);
    const digits = input.value.replace(/\D/g, "");

    if (digits.length > maxDigits) {
      input.value = displayValue;
      const restoredCaret = caretFromDigitsToRight(displayValue, digitsToRight);
      input.setSelectionRange(restoredCaret, restoredCaret);
      return;
    }

    const nextCents = digitsToCents(digits, allowZero);
    const nextDisplay = nextCents == null ? "" : formatCents(nextCents);
    const nextCaret = caretFromDigitsToRight(nextDisplay, digitsToRight);

    input.value = nextDisplay;
    input.setSelectionRange(nextCaret, nextCaret);
    pendingCaretRef.current = nextCaret;
    onValueChange(nextCents);
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    onKeyDown?.(event);

    if (event.defaultPrevented) {
      return;
    }

    const input = event.currentTarget;
    const start = input.selectionStart;
    const end = input.selectionEnd;

    if (start == null || end == null || start !== end) {
      return;
    }

    if (event.key === "Backspace" && start > 0) {
      const char = input.value[start - 1];

      if (char === "." || char === ",") {
        input.setSelectionRange(start - 1, start - 1);
      }

      return;
    }

    if (event.key === "Delete" && start < input.value.length) {
      const char = input.value[start];

      if (char === "." || char === ",") {
        input.setSelectionRange(start + 1, start + 1);
      }
    }
  }

  return (
    <input
      {...props}
      ref={setRefs}
      type="text"
      inputMode="numeric"
      placeholder="0,00"
      value={displayValue}
      onChange={handleChange}
      onBlur={onBlur}
      onKeyDown={handleKeyDown}
      className={cn(className)}
    />
  );
}

export { CurrencyInput };
