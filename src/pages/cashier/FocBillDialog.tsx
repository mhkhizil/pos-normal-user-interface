import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/Button";
import type { AdjustmentReason } from "@/core/domain/entities/Cashier";
import { formatPosMoney } from "@/lib/pos/orderListDisplay";

interface FocBillDialogProps {
  /** What the guests are being let off, so the cashier sees it before confirming. */
  amount: string;
  /** The room the bill belongs to, so the title names it. */
  room: string;
  reasons: AdjustmentReason[];
  /** Room wording, from `useRoomText`: KTV says FOC, the spa may word it differently. */
  tr: (key: string, options?: Record<string, unknown>) => string;
  isBusy?: boolean;
  onConfirm: (compReasonId: string) => void;
  onClose: () => void;
}

const tileClass =
  "min-h-11 rounded-md border px-2 py-2 text-left text-sm font-semibold transition disabled:opacity-50";

/**
 * The whole bill on the house. Every chargeable line is comped under the reason
 * and the room is closed after them, so the order comes to nothing and no payment
 * follows. The reason is what the FOC report groups by, so a bill cannot be given
 * away without one.
 */
export function FocBillDialog({
  amount,
  room,
  reasons,
  tr,
  isBusy = false,
  onConfirm,
  onClose,
}: FocBillDialogProps) {
  const { t } = useTranslation();
  const offered = reasons.filter((reason) => reason.isActive !== false);
  const [chosen, setChosen] = useState("");

  return (
    <div className="fixed inset-0 z-40 grid place-items-center bg-black/75 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="foc-bill-title"
        className="max-h-[calc(100vh-2rem)] w-full max-w-md space-y-4 overflow-y-auto rounded-lg border border-slate-700 bg-slate-950 p-5 text-slate-100"
      >
        <div>
          <h2 id="foc-bill-title" className="text-lg font-bold">
            {tr("focBillTitle", { room })}
          </h2>
          <p className="mt-1 text-sm text-slate-400">{tr("focBillHint")}</p>
        </div>

        <div className="flex items-center justify-between gap-2 rounded-md border border-slate-800 bg-slate-900/60 px-3 py-2">
          <span className="text-xs uppercase tracking-wide text-slate-400">
            {tr("focBillAmount")}
          </span>
          <span className="text-lg font-bold tabular-nums">{formatPosMoney(amount)}</span>
        </div>

        {offered.length ? (
          <div className="grid grid-cols-2 gap-2 min-[500px]:grid-cols-3">
            {offered.map((reason) => (
              <button
                key={reason.id}
                type="button"
                disabled={isBusy}
                aria-pressed={chosen === reason.id}
                onClick={() => setChosen(reason.id)}
                className={[
                  tileClass,
                  chosen === reason.id
                    ? "border-blue-500 bg-blue-600/20"
                    : "border-slate-700 bg-slate-900 hover:border-blue-500",
                ].join(" ")}
              >
                {reason.name}
              </button>
            ))}
          </div>
        ) : (
          // Without a reason the comp cannot be recorded, so it stays shut.
          <p className="text-sm text-slate-500">{tr("focBillNoReason")}</p>
        )}

        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" disabled={isBusy} onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button
            disabled={!chosen || isBusy}
            isLoading={isBusy}
            onClick={() => {
              if (!chosen) return;
              onConfirm(chosen);
            }}
          >
            {tr("focBillConfirm")}
          </Button>
        </div>
      </div>
    </div>
  );
}
