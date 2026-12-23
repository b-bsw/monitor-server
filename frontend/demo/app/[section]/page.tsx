import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function DemoInfo() {
  return (
    <main className="grid min-h-dvh place-content-center gap-4 p-6 text-center">
      <h1 className="text-xl font-medium">Server Monitor · Demo</h1>
      <p className="max-w-sm text-sm text-muted-foreground">
        This dashboard uses simulated data. Sign-in and server settings require a backend.
      </p>
      <Button asChild variant="outline">
        <Link href="/dashboard">Back to dashboard</Link>
      </Button>
    </main>
  );
}
