'use client';

import { Navbar } from '@/features/landing/components/Navbar';
import { Footer } from '@/features/landing/components/Footer';
import { Button } from '@/components/ui/Button';

export default function ContactPage() {
  return (
    <>
      <Navbar />
      <main className="min-h-[80vh] flex items-center justify-center pt-24 pb-16 px-6">
        <div className="max-w-2xl w-full text-center">
          <h1 className="text-4xl font-bold mb-4">Contact Sales</h1>
          <p className="text-lg text-neutral-600 dark:text-neutral-400 mb-8">
            Interested in learning how KantaSwara can transform your business? Get in touch with our team today.
          </p>
          <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-8 shadow-sm text-left">
            <form className="space-y-6" onSubmit={(e) => e.preventDefault()}>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-2">
                  <label className="text-sm font-medium text-neutral-900 dark:text-neutral-100">First Name</label>
                  <input type="text" className="w-full px-4 py-2 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-lg focus:outline-none focus:border-orange-500" placeholder="Jane" />
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium text-neutral-900 dark:text-neutral-100">Last Name</label>
                  <input type="text" className="w-full px-4 py-2 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-lg focus:outline-none focus:border-orange-500" placeholder="Doe" />
                </div>
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium text-neutral-900 dark:text-neutral-100">Work Email</label>
                <input type="email" className="w-full px-4 py-2 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-lg focus:outline-none focus:border-orange-500" placeholder="jane@company.com" />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium text-neutral-900 dark:text-neutral-100">Company</label>
                <input type="text" className="w-full px-4 py-2 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-lg focus:outline-none focus:border-orange-500" placeholder="Acme Inc" />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium text-neutral-900 dark:text-neutral-100">How can we help?</label>
                <textarea className="w-full px-4 py-2 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-lg focus:outline-none focus:border-orange-500 min-h-[120px] resize-none" placeholder="Tell us about your use case..."></textarea>
              </div>
              <Button type="submit" variant="primary" size="lg" className="w-full">
                Send Message
              </Button>
            </form>
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}
