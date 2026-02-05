// =============================================================================
// FAQ PAGE - Frequently asked questions
// =============================================================================

import { useState } from 'react'
import { Link } from 'react-router-dom'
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
        q: 'What is Plane?',
        a: 'Plane is an AI-powered planning tool that helps you create detailed, actionable plans for any project. Simply describe what you want to achieve, and Plane generates a complete plan with tasks, timelines, and dependencies.',
      },
      {
        q: 'Why was Plane created?',
        a: 'We built Plane because creating comprehensive project plans is time-consuming and often overwhelming. Whether you\'re launching a startup, planning a marketing campaign, or organizing a team event, Plane helps you go from idea to actionable plan in minutes, not hours.',
      },
      {
        q: 'Who is Plane for?',
        a: 'Plane is designed for anyone who needs to plan projects: entrepreneurs, product managers, marketers, event planners, freelancers, and teams of all sizes. If you have a goal and need a roadmap to achieve it, Plane can help.',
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
        a: 'Yes. Team and Enterprise plans include collaboration features. You can invite team members to workspaces, assign tasks, and work together on plans in real-time.',
      },
    ],
  },
  {
    category: 'Pricing',
    questions: [
      {
        q: 'Is there a free plan?',
        a: 'Yes. Our free plan includes up to 3 plans per workspace with basic AI generation. It\'s perfect for individuals getting started or trying out the platform.',
      },
      {
        q: 'What\'s included in the Pro plan?',
        a: 'Pro includes unlimited plans, advanced AI generation, custom templates, priority support, and export to all formats. It\'s ideal for professionals who need more power and flexibility.',
      },
      {
        q: 'Can I change plans later?',
        a: 'Yes. You can upgrade or downgrade your plan at any time. If you upgrade, you\'ll be charged the prorated difference. If you downgrade, the change takes effect at your next billing cycle.',
      },
      {
        q: 'Do you offer refunds?',
        a: 'We offer a 14-day money-back guarantee on all paid plans. If you\'re not satisfied, contact support within 14 days of your purchase for a full refund.',
      },
    ],
  },
  {
    category: 'Privacy & Security',
    questions: [
      {
        q: 'Is my data secure?',
        a: 'Yes. We use industry-standard encryption for data in transit and at rest. Your plans and workspace data are private by default and only accessible to you and your team members.',
      },
      {
        q: 'Do you use my data to train AI models?',
        a: 'No. We do not use your plans or any workspace content to train AI models. Your data remains private and is only used to provide the service.',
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
    <div className="min-h-screen flex flex-col bg-background">
      <Header />

      <main className="flex-1 px-6 py-16">
        <div className="max-w-2xl mx-auto">
          {/* Header */}
          <div className="text-center mb-12">
            <h1 className="text-3xl font-semibold mb-3">Frequently Asked Questions</h1>
            <p className="text-muted-foreground">
              Everything you need to know about Plane.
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
            <Link
              to="/login"
              className="text-sm text-primary hover:underline"
            >
              Contact Support
            </Link>
          </div>
        </div>
      </main>
    </div>
  )
}
