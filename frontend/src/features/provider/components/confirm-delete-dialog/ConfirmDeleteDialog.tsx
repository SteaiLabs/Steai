import { useState } from "react";

import { LoaderCircle, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { toAppError } from "@/lib/app-error";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
  Button
} from "@/ui";

type ConfirmDeleteDialogProps = {
  target: string;
  description: string;
  successMessage: string;
  pending: boolean;
  disabled?: boolean;
  onConfirm: () => Promise<void>;
};

export function ConfirmDeleteDialog({
  target,
  description,
  successMessage,
  pending,
  disabled,
  onConfirm
}: ConfirmDeleteDialogProps) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  async function confirm() {
    setError("");
    try {
      await onConfirm();
      setOpen(false);
      toast.success(successMessage);
    } catch (cause) {
      const message = toAppError(cause).message;
      setError(message);
      toast.error(message);
    }
  }
  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!pending) {
          setError("");
          setOpen(next);
        }
      }}
    >
      <AlertDialogTrigger asChild>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={pending || disabled}
          aria-label={"Delete " + target}
        >
          <Trash2 aria-hidden="true" /> Delete
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent className="max-h-[90dvh] overflow-y-auto break-words">
        <AlertDialogHeader>
          <AlertDialogTitle>Delete {target}?</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={pending}
            onClick={(event) => {
              event.preventDefault();
              void confirm();
            }}
          >
            {pending && <LoaderCircle aria-hidden="true" className="animate-spin" />}{" "}
            {pending ? "Deleting…" : "Delete"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
