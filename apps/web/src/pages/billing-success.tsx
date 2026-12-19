import { useEffect } from "react";
import { useLocation } from "wouter";
import { CheckCircle2 } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";

export default function BillingSuccess() {
  const [, setLocation] = useLocation();

  useEffect(() => {
    const timer = setTimeout(() => {
      setLocation("/settings");
    }, 3000);
    return () => clearTimeout(timer);
  }, [setLocation]);

  return (
    <div className="min-h-[100dvh] flex items-center justify-center bg-background px-4">
      <Card className="w-full max-w-md shadow-lg border-primary/20">
        <CardContent className="pt-10 pb-10 flex flex-col items-center text-center">
          <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mb-6">
            <CheckCircle2 className="w-8 h-8" />
          </div>
          <h1 className="text-2xl font-bold mb-2 text-foreground">You are on Pro</h1>
          <p className="text-muted-foreground mb-8">
            Thanks for upgrading. The Pro limits apply to your account now.
          </p>
          <p className="text-sm text-muted-foreground animate-pulse">
            Redirecting back to settings...
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
