export default function MaintenanceNotice({ shopName }: { shopName: string }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <p className="text-5xl" aria-hidden="true">
          🛠️
        </p>
        <h1 className="bn mt-4 text-2xl font-bold text-slate-900">{shopName}</h1>
        <p className="bn mt-3 text-slate-600">ওয়েবসাইটে সাময়িক রক্ষণাবেক্ষণ চলছে। কিছুক্ষণ পরে আবার চেষ্টা করুন।</p>
        <p className="mt-1 text-sm text-slate-500">We are doing maintenance. Please come back shortly.</p>
        <a href="/login" className="mt-6 inline-block rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
          কর্মী লগইন / Staff login
        </a>
      </div>
    </main>
  );
}
