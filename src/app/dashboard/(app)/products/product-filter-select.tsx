"use client";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export type FilterOption = {
  value: string;
  label: string;
};

type ProductFilterSelectProps = {
  value: string;
  onChange: (value: string) => void;
  options: FilterOption[];
  placeholder: string;
  ariaLabel: string;
  className?: string;
};

export function ProductFilterSelect({
  value,
  onChange,
  options,
  placeholder,
  ariaLabel,
  className = "w-[190px]",
}: ProductFilterSelectProps) {
  return (
    <Select value={value} onValueChange={(next) => onChange(next ?? options[0]?.value ?? "")}>
      <SelectTrigger className={className} aria-label={ariaLabel}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export const PRODUCT_TYPE_OPTIONS: FilterOption[] = [
  { value: "ALL", label: "Todos os tipos" },
  { value: "STANDARD", label: "Comum" },
  { value: "SUPPLY", label: "Insumo" },
  { value: "FRACTIONAL", label: "Dose" },
  { value: "COMBO", label: "Combo" },
];

export function buildCategoryOptions(
  categories: { id: string; name: string }[],
): FilterOption[] {
  return [
    { value: "ALL", label: "Todas as categorias" },
    ...categories.map((category) => ({
      value: category.id,
      label: category.name,
    })),
  ];
}
