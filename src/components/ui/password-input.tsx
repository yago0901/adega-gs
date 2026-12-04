"use client";

import * as React from "react";
import { Eye, EyeOff } from "lucide-react";

import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type PasswordInputProps = Omit<React.ComponentProps<"input">, "type"> & {
  unstyled?: boolean;
  buttonClassName?: string;
};

function PasswordInput({
  className,
  buttonClassName,
  unstyled = false,
  ...props
}: PasswordInputProps) {
  const [visible, setVisible] = React.useState(false);
  const type = visible ? "text" : "password";
  const fieldClassName = cn(className, "pr-11");

  return (
    <div className="relative">
      {unstyled ? (
        <input {...props} type={type} className={fieldClassName} />
      ) : (
        <Input {...props} type={type} className={fieldClassName} />
      )}

      <button
        type="button"
        onClick={() => setVisible((current) => !current)}
        aria-label={visible ? "Ocultar senha" : "Mostrar senha"}
        aria-pressed={visible}
        className={cn(
          "absolute inset-y-0 right-0 flex w-11 items-center justify-center text-slate-400 transition hover:text-slate-600",
          buttonClassName,
        )}
      >
        {visible ? (
          <EyeOff className="h-4 w-4" aria-hidden="true" />
        ) : (
          <Eye className="h-4 w-4" aria-hidden="true" />
        )}
      </button>
    </div>
  );
}

export { PasswordInput };
