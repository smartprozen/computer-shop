import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

export default function MaintenanceNotice({ shopName }: { shopName: string }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-base-200 px-4">
      <Card className="w-full max-w-lg p-8 text-center">
        <p className="text-5xl" aria-hidden="true">
          🛠️
        </p>
        <h1 className="bn mt-4 text-2xl font-bold text-base-content">{shopName}</h1>
        <p className="bn mt-3 text-base-content/70">ওয়েবসাইটে সাময়িক রক্ষণাবেক্ষণ চলছে। কিছুক্ষণ পরে আবার চেষ্টা করুন।</p>
        <p className="mt-1 text-sm text-base-content/60">We are doing maintenance. Please come back shortly.</p>
        <Button asChild variant="outline" size="sm" className="mt-6">
          <a href="/login" className="bn">কর্মী লগইন / Staff login</a>
        </Button>
      </Card>
    </main>
  );
}
