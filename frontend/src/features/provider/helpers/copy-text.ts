import { toast } from "sonner";

export async function copyText(value: string, label: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(value);
    toast.success(label + " copied.");
  } catch {
    toast.error("Clipboard unavailable. Select and copy the displayed text instead.");
  }
}
