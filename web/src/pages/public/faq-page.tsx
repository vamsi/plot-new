// =============================================================================
// FAQ PAGE - Frequently asked questions
// =============================================================================

import { useState } from 'react'
import { Header } from '@/components/header'
import { ChevronDown } from 'lucide-react'
import { cn } from '@/lib/utils'

// =============================================================================
// FAQ DATA
// =============================================================================

const FAQS = [
  {
    category: 'General',
    questions: [
      {
        q: 'What is Plot?',
        a: 'Plot is an AI-powered planning tool that helps you create detailed, actionable plans for any project. Simply describe what you want to achieve, and Plot generates a complete plan with tasks, timelines, and dependencies.',
      },
      {
        q: 'Why was Plot created?',
        a: 'We built Plot because creating comprehensive project plans is time-consuming and often overwhelming. Whether you\'re launching a startup, planning a marketing campaign, or organizing a team event, Plot helps you go from idea to actionable plan in minutes, not hours.',
      },
      {
        q: 'Who is Plot for?',
        a: 'Plot is especially strong for product, growth, delivery, and founder-led teams that need to turn launches, builds, and campaigns into execution-ready plans. It can handle broader planning too, but the highest-value workflows are the ones with real coordination cost.',
      },
    ],
  },
  {
    category: 'Features',
    questions: [
      {
        q: 'How does AI planning work?',
        a: 'You describe your goal in natural language, and our AI analyzes your requirements to generate a structured plan. It breaks down your goal into actionable tasks, suggests timelines, identifies dependencies, and creates a visual roadmap you can customize.',
      },
      {
        q: 'Can I customize the generated plans?',
        a: 'Yes. Every plan is fully editable. You can add, remove, or modify tasks, adjust timelines, change dependencies, and reorganize the structure. The AI gives you a starting point; you make it yours.',
      },
      {
        q: 'What templates are available?',
        a: 'We offer templates for common use cases including product launches, marketing campaigns, startup MVPs, fundraising, team onboarding, and more. Templates give you a pre-built structure that you can customize to your needs.',
      },
      {
        q: 'Can I collaborate with my team?',
        a: 'Yes. You can invite collaborators to shared plots, assign work, and keep everyone aligned around the same plan. If you need help rolling Plot out across a larger team, contact us.',
      },
    ],
  },
  {
    category: 'Pricing',
    questions: [
      {
        q: 'Is there a free plan?',
        a: 'Yes. Every new account starts with 5,000 free credits so you can generate a real plot, refine it, and test artifacts before paying.',
      },
      {
        q: 'How does billing work?',
        a: 'Plot uses credit packs for AI-heavy actions like generation, chat, artifact creation, research, and progress analysis. You start with free credits, then buy more only when you need them.',
      },
      {
        q: 'What happens when I run out of credits?',
        a: 'Your existing plots stay available. When you want to keep using AI features, you can buy another credit pack and continue where you left off.',
      },
      {
        q: 'Can my team buy larger volumes?',
        a: 'Yes. If you are coordinating multiple launches, clients, or internal workstreams, reach out and we can help with higher-volume buying and onboarding support.',
      },
    ],
  },
  {
    category: 'Privacy & Security',
    questions: [
      {
        q: 'Is my data secure?',
        a: 'Yes. We use industry-standard encryption for data in transit and at rest. Your plots are private by default and only accessible to the people you share them with.',
      },
      {
        q: 'Do you use my data to train AI models?',
        a: 'No. We do not use your plots or shared content to train AI models. Your data is used to provide the service itself, not to train foundation models.',
      },
    ],
  },
]

// =============================================================================
// COMPONENT
// =============================================================================

function FaqItem({ question, answer }: { question: string; answer: string }) {
  const [isOpen, setIsOpen] = useState(false)

  return (
    <div className="border-b border-border last:border-0">
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center justify-between w-full py-4 text-left"
      >
        <span className="font-medium pr-4">{question}</span>
        <ChevronDown
          className={cn(
            'w-4 h-4 text-muted-foreground transition-transform flex-shrink-0',
            isOpen && 'rotate-180'
          )}
        />
      </button>
      <div
        className={cn(
          'overflow-hidden transition-all',
          isOpen ? 'max-h-96 pb-4' : 'max-h-0'
        )}
      >
        <p className="text-sm text-muted-foreground leading-relaxed">{answer}</p>
      </div>
    </div>
  )
}

export function FaqPage() {
  return (
    <div className="min-h-dvh flex flex-col bg-background">
      <Header />

      <main className="flex-1 px-6 py-16">
        <div className="max-w-2xl mx-auto">
          {/* Header */}
          <div className="text-center mb-12">
            <h1 className="text-3xl font-semibold mb-3">Frequently Asked Questions</h1>
            <p className="text-muted-foreground">
              Everything you need to know about Plot.
            </p>
          </div>

          {/* FAQ Sections */}
          <div className="space-y-10">
            {FAQS.map((section) => (
              <div key={section.category}>
                <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider mb-4">
                  {section.category}
                </h2>
                <div className="bg-card border border-border rounded-lg px-4">
                  {section.questions.map((faq) => (
                    <FaqItem key={faq.q} question={faq.q} answer={faq.a} />
                  ))}
                </div>
              </div>
            ))}
          </div>

          {/* Contact */}
          <div className="text-center mt-12 p-6 bg-muted/50 rounded-lg">
            <h3 className="font-medium mb-2">Still have questions?</h3>
            <p className="text-sm text-muted-foreground mb-4">
              Can't find the answer you're looking for? We're here to help.
            </p>
            <a
              href="mailto:feedback@plane.so?subject=Plot%20support"
              className="text-sm text-primary hover:underline"
            >
              Contact support
            </a>
          </div>
        </div>
      </main>
    </div>
  )
}
