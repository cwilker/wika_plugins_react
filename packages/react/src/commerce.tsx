import { useState, type ReactNode } from "react";
import { createCommerceClient, type CommerceWallet } from "@wika/core";
export type PurchaseButtonProps = {
  productId: string;
  wallet: CommerceWallet;
  apiBase?: string;
  children?: ReactNode;
  onPaid?: (result: unknown) => void;
  onError?: (error: Error) => void;
};
/** Merchant access checks, not this component, protect valuable resources. */
export function PurchaseButton({
  productId,
  wallet,
  apiBase,
  children,
  onPaid,
  onError,
}: PurchaseButtonProps) {
  const [pending, setPending] = useState(false),
    [error, setError] = useState("");
  return (
    <>
      <button
        type="button"
        disabled={pending}
        onClick={async () => {
          setPending(true);
          setError("");
          try {
            const client = createCommerceClient(apiBase);
            const order = await client.createOrder(
              productId,
              crypto.randomUUID()
            );
            const result = await client.checkout(wallet, order);
            onPaid?.(result);
          } catch (e) {
            const error = e instanceof Error ? e : new Error(String(e));
            setError(error.message);
            onError?.(error);
          } finally {
            setPending(false);
          }
        }}
      >
        {pending ? "Review in Wika Wallet" : children ?? "Unlock with Wika"}
      </button>
      {error && <p role="alert">{error}</p>}
    </>
  );
}
export const MembershipButton = PurchaseButton;
export function AccessBoundary({
  allowed,
  children,
  locked,
}: {
  allowed: boolean;
  children: ReactNode;
  locked: ReactNode;
}) {
  return <>{allowed ? children : locked}</>;
}
export function PurchaseStatus({ status }: { status: string }) {
  return (
    <p role="status" aria-live="polite">
      {status}
    </p>
  );
}
export function UnlockPanel({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section aria-label={title}>
      <h2>{title}</h2>
      {children}
    </section>
  );
}
