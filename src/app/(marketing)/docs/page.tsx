import React from 'react';
import { Navbar } from '@/features/landing/components/Navbar';
import { Footer } from '@/features/landing/components/Footer';

export const metadata = {
  title: 'Documentation | KantaSwara',
  description: 'Documentation for KantaSwara Voice AI Agent',
};

export default function DocsPage() {
  return (
    <main className="min-h-screen bg-black text-white flex flex-col">
      <Navbar />
      
      <div className="flex-1 flex flex-col items-center justify-center text-center p-8 mt-24">
        <h1 className="text-4xl md:text-5xl font-bold mb-6 bg-gradient-to-r from-orange-400 to-orange-600 bg-clip-text text-transparent">
          Documentation
        </h1>
        <p className="text-xl text-zinc-400 max-w-2xl mx-auto mb-12">
          Our developer documentation and guides are currently being updated for the latest V2 API release. 
          Please check back soon.
        </p>
        
        <div className="p-8 border border-zinc-800 rounded-2xl bg-zinc-900/50 backdrop-blur-sm max-w-md w-full">
          <h2 className="text-2xl font-semibold mb-4">Need help now?</h2>
          <p className="text-zinc-400 mb-6">
            If you need immediate assistance or access to the legacy API documentation, please contact our support team.
          </p>
          <a 
            href="mailto:support@kantaswara.com"
            className="inline-flex items-center justify-center px-6 py-3 border border-transparent text-base font-medium rounded-md text-black bg-white hover:bg-zinc-200 transition-colors w-full"
          >
            Contact Support
          </a>
        </div>
      </div>

      <Footer />
    </main>
  );
}
