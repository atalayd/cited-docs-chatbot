import { useEffect } from "react";
import { useLocation } from "wouter";
import { AlertCircle } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";

export default function BillingCancel() {
  const [, setLocation] = useLocation();

  useEffect(() => {
    const timer = setTimeout(() => {
      setLocation("/settings");
    }, 2000);
    return () => clearTimeout(timer);
  }, [setLocation]);

  return (
    <div className="min-h-[100dvh] flex items-center justify-center bg-background px-4">
      <Card className="w-full max-w-md shadow-lg">
        <CardContent className="pt-10 pb-10 flex flex-col items-center text-center">
          <div className="w-16 h-16 rounded-full bg-amber-100 text-amber-600 flex items-center justify-center mb-6">
            <AlertCircle className="w-8 h-8" />
          </div>
          <h1 className="text-2xl font-bold mb-2 text-foreground">Checkout Cancelled</h1>
          <p className="text-muted-foreground mb-8">
            No changes were made to your account or billing.
          </p>
          <p className="text-sm text-muted-foreground animate-pulse">
            Redirecting back to settings...
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
