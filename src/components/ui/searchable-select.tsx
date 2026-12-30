import * as React from "react";
import { Check, ChevronsUpDown } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

export interface SearchableOption {
  value: string;
  label: string;
  description?: string | undefined;
  keywords?: string[] | undefined;
  disabled?: boolean | undefined;
}

export interface SearchableSelectProps {
  options: SearchableOption[];
  value?: string | undefined;
  defaultValue?: string | undefined;
  onValueChange?: ((value: string) => void) | undefined;
  name?: string | undefined;
  placeholder?: string | undefined;
  searchPlaceholder?: string | undefined;
  emptyText?: string | undefined;
  disabled?: boolean | undefined;
  className?: string | undefined;
  ariaLabel?: string | undefined;
}

/**
 * Searchable single-select combobox built on Popover + Command.
 * Indexes label, description, value, and aliases/keywords with multi-token matching.
 */
export function SearchableSelect({
  options,
  value,
  defaultValue = "",
  onValueChange,
  name,
  placeholder = "Select...",
  searchPlaceholder = "Search by name, alias, or code...",
  emptyText = "No matching option found.",
  disabled = false,
  className,
  ariaLabel,
}: SearchableSelectProps) {
  const isControlled = value !== undefined;
  const [internalValue, setInternalValue] = React.useState(defaultValue);
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");

  React.useEffect(() => {
    if (!isControlled) {
      setInternalValue(defaultValue);
    }
  }, [defaultValue, isControlled]);

  const selectedValue = isControlled ? (value ?? "") : internalValue;
  const selected = React.useMemo(
    () => options.find((opt) => opt.value === selectedValue),
    [options, selectedValue],
  );

  const filteredOptions = React.useMemo(() => {
    const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return options;
    return options.filter((opt) => {
      const haystack = [opt.label, opt.description ?? "", opt.value, ...(opt.keywords ?? [])]
        .join(" ")
        .toLowerCase();
      return tokens.every((tok) => haystack.includes(tok));
    });
  }, [options, query]);

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen);
    if (!nextOpen) setQuery("");
  };

  const handleSelect = (nextValue: string) => {
    if (!isControlled) {
      setInternalValue(nextValue);
    }
    onValueChange?.(nextValue);
    setOpen(false);
    setQuery("");
  };

  return (
    <>
      {name ? <input type="hidden" name={name} value={selectedValue} /> : null}
      <Popover open={open} onOpenChange={handleOpenChange} modal>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            role="combobox"
            aria-expanded={open}
            aria-label={ariaLabel}
            disabled={disabled}
            className={cn(
              "h-9 w-full min-w-0 justify-between gap-2 bg-transparent px-3 font-normal shadow-sm hover:bg-transparent",
              !selected && "text-muted-foreground",
              className,
            )}
          >
            <span className="min-w-0 truncate text-left">
              {selected ? selected.label : placeholder}
            </span>
            <ChevronsUpDown className="size-3.5 shrink-0 opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          className="min-w-[var(--radix-popover-trigger-width)] w-auto max-w-[min(28rem,92vw)] p-0"
        >
          <Command shouldFilter={false}>
            <CommandInput
              value={query}
              onValueChange={setQuery}
              placeholder={searchPlaceholder}
            />
            <CommandList onWheel={(e) => e.stopPropagation()} className="max-h-64">
              {filteredOptions.length === 0 ? (
                <CommandEmpty>{emptyText}</CommandEmpty>
              ) : (
                <CommandGroup>
                  {filteredOptions.map((opt) => {
                    const isSelected = opt.value === selectedValue;
                    return (
                      <CommandItem
                        key={opt.value}
                        value={opt.value}
                        disabled={opt.disabled ?? false}
                        onSelect={() => handleSelect(opt.value)}
                        className="flex items-start gap-2 py-2"
                      >
                        <Check
                          className={cn(
                            "mt-0.5 size-4 shrink-0 text-primary",
                            isSelected ? "opacity-100" : "opacity-0",
                          )}
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-medium leading-tight">{opt.label}</p>
                          {opt.description ? (
                            <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                              {opt.description}
                            </p>
                          ) : null}
                        </div>
                      </CommandItem>
                    );
                  })}
                </CommandGroup>
              )}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
    </>
  );
}
