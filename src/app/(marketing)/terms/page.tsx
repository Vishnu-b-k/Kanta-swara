import Link from 'next/link';

export default function TermsPage() {
  return (
    <div className="min-h-screen bg-black text-zinc-300 py-24 px-6 relative overflow-hidden">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-zinc-900/40 via-black to-black -z-10" />
      <div className="max-w-3xl mx-auto">
        <Link href="/" className="text-[#ff6600] hover:underline mb-8 inline-block text-sm">
          &larr; Back to Home
        </Link>
        <h1 className="text-4xl md:text-5xl font-bold text-white mb-8 tracking-tight">Terms of Service</h1>
        <p className="text-sm text-zinc-500 mb-12">Last Updated: {new Date().toLocaleDateString()}</p>
        
        <div className="space-y-8 text-sm md:text-base leading-relaxed">
          <section>
            <h2 className="text-xl font-semibold text-white mb-4">1. Acceptance of Terms</h2>
            <p className="text-zinc-300">
              By accessing and using KantaSwara's services, you agree to be bound by these Terms of Service. If you do not agree to these terms, please do not use our services.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-white mb-4">2. Description of Service</h2>
            <p className="text-zinc-300">
              KantaSwara provides AI-powered voice agent infrastructure for B2B applications. We reserve the right to modify, suspend, or discontinue any part of the service at any time.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-white mb-4">3. User Accounts & Security</h2>
            <p className="text-zinc-300">
              You are responsible for maintaining the confidentiality of your account credentials. You must immediately notify us of any unauthorized use of your account.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-white mb-4">4. Acceptable Use</h2>
            <p className="text-zinc-300">
              You agree not to use the service for any unlawful purpose or in any way that interrupts, damages, or impairs the service. You may not use our voice agents to impersonate individuals without consent or conduct fraudulent activities.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-white mb-4">5. Limitation of Liability</h2>
            <p className="text-zinc-300">
              KantaSwara shall not be liable for any indirect, incidental, special, consequential, or punitive damages resulting from your use of or inability to use the service.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
