"use client";

import { useFormContext } from "react-hook-form";

import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  Textarea
} from "@/ui";
import { serviceFormatExamples } from "@/features/provider/constants/service-format-examples";
import {
  JsonFormatTextSchema,
  type ProviderServiceFormValues
} from "@/features/provider/schemas/provider-service.schema";

type Props = { name: "inputFormat" | "outputFormat"; label: string };

export function JsonFormatField({ name, label }: Props) {
  const form = useFormContext<ProviderServiceFormValues>();
  return (
    <FormField
      control={form.control}
      name={name}
      render={({ field }) => {
        const isValid = JsonFormatTextSchema.safeParse(field.value).success;
        const setValue = (value: string) =>
          form.setValue(name, value, { shouldDirty: true, shouldValidate: true });
        return (
          <FormItem className="min-w-0">
            <FormLabel>{label}</FormLabel>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                aria-label={"Format " + label}
                disabled={!isValid}
                onClick={() =>
                  setValue(JSON.stringify(JSON.parse(field.value.trim() || "{}"), null, 2))
                }
              >
                Format
              </Button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    aria-label={"Insert example for " + label}
                  >
                    Insert example
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start">
                  {serviceFormatExamples.map((example) => (
                    <DropdownMenuItem
                      key={example.label}
                      onSelect={() => setValue(JSON.stringify(example[name], null, 2))}
                    >
                      {example.label}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
            <FormControl>
              <Textarea {...field} rows={10} spellCheck={false} className="font-mono text-xs" />
            </FormControl>
            <FormDescription>
              JSON object describing your format or example payload. Blank saves as {"{}"}.
              Inserting an example replaces this field. These are documentation, not enforced JSON
              Schema rules.
            </FormDescription>
            <FormMessage />
          </FormItem>
        );
      }}
    />
  );
}
