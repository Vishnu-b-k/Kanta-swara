import Link from 'next/link';

export default function PrivacyPage() {
  return (
    <div className="min-h-screen bg-black text-zinc-300 py-24 px-6 relative overflow-hidden">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-zinc-900/40 via-black to-black -z-10" />
      <div className="max-w-3xl mx-auto">
        <Link href="/" className="text-[#ff6600] hover:underline mb-8 inline-block text-sm">
          &larr; Back to Home
        </Link>
        <h1 className="text-4xl md:text-5xl font-bold text-white mb-8 tracking-tight">Privacy Policy</h1>
        <p className="text-sm text-zinc-500 mb-12">Last Updated: {new Date().toLocaleDateString()}</p>
        
        <div className="space-y-8 text-sm md:text-base leading-relaxed">
          <section>
            <h2 className="text-xl font-semibold text-white mb-4">1. Information We Collect</h2>
            <p className="text-zinc-300">
              We collect information you provide directly to us, such as when you create an account, build an AI agent, or communicate with us. This includes your name, email address, organization details, and the data you upload to train your agents.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-white mb-4">2. How We Use Your Information</h2>
            <p className="text-zinc-300">
              We use the information we collect to operate, maintain, and improve our services. Your data is used exclusively within your isolated tenant workspace to power your custom AI agents.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-white mb-4">3. Data Security & Isolation</h2>
            <p className="text-zinc-300">
              KantaSwara implements enterprise-grade security measures. We use Row Level Security (RLS) and strict tenant isolation to ensure your organizational data is never accessible to other tenants or used to train public models.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-white mb-4">4. Third-Party Services</h2>
            <p className="text-zinc-300">
              We may use third-party service providers (such as LLM providers and voice synthesis APIs) to process your data. We ensure all our partners adhere to strict confidentiality and data protection standards.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-white mb-4">5. Contact Us</h2>
            <p className="text-zinc-300">
              If you have any questions about this Privacy Policy or our data practices, please contact our security team at privacy@kantaswara.com.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
