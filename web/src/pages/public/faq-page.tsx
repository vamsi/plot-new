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
        a: 'Plot is an autonomous execution platform where AI agents do real work. You describe missions — launches, builds, campaigns, operations — and agents break them into workstreams, generate artifacts, use tools, and keep executing.',
      },
      {
        q: 'Why was Plot created?',
        a: 'Founders and small teams are drowning in execution. You know what needs to happen, but doing it takes all your time. Plot gives you AI agents that handle execution while you focus on strategy.',
      },
      {
        q: 'Who is Plot for?',
        a: 'Startup founders and small teams (2-20) who are wearing too many hats. If you\'re the founder who is also the marketer, PM, ops person, and content writer, Plot gives you agents for all of that.',
      },
    ],
  },
  {
    category: 'Features',
    questions: [
      {
        q: 'How does agent execution work?',
        a: 'You describe a mission in plain language. Agents analyze the goal, break it into execution workstreams, assign themselves to tasks, generate artifacts like docs, briefs, and emails, and use tools to interact with external systems. You review output, redirect priorities, and agents keep shipping.',
      },
      {
        q: 'Can I control what agents produce?',
        a: 'Yes. Every mission is fully editable. You can add, remove, or modify tasks, redirect agents, change priorities, and reorganize the structure. Agents give you a running start; you steer the outcome.',
      },
      {
        q: 'What mission types are available?',
        a: 'We offer mission templates for launches, content engines, MVP builds, agent ops, team onboarding, and more. Templates give you a pre-built execution structure that agents start working on immediately.',
      },
      {
        q: 'Can I collaborate with my team?',
        a: 'Yes. You can invite collaborators to shared plots, assign work, and keep everyone aligned around the same mission. If you need help rolling Plot out across a larger team, contact us.',
      },
      {
        q: 'What are MCP tools?',
        a: 'MCP (Model Context Protocol) tools let agents interact with external systems — sending messages, updating databases, pulling data from APIs, and more. This means agents don\'t just produce documents; they execute across your stack.',
      },
    ],
  },
  {
    category: 'Pricing',
    questions: [
      {
        q: 'Is there a free plan?',
        a: 'Yes. Every new account starts with 5,000 free credits so you can deploy agents on a real mission, see what they produce, and test artifacts before paying.',
      },
      {
        q: 'How does billing work?',
        a: 'Plot uses credit packs for agent execution — generation, artifact creation, tool usage, research, and progress analysis. You start with free credits, then buy more only when you need them.',
      },
      {
        q: 'What happens when I run out of credits?',
        a: 'Your existing missions and artifacts stay available. When you want agents to keep executing, buy another credit pack and continue where you left off.',
      },
      {
        q: 'Can my team buy larger volumes?',
        a: 'Yes. If you are running multiple missions, client engagements, or internal workstreams, reach out and we can help with higher-volume buying and onboarding support.',
      },
    ],
  },
  {
    category: 'Privacy & Security',
    questions: [
      {
        q: 'Is my data secure?',
        a: 'Yes. We use industry-standard encryption for data in transit and at rest. Your missions are private by default and only accessible to the people you share them with.',
      },
      {
        q: 'Do you use my data to train AI models?',
        a: 'No. We do not use your missions or shared content to train AI models. Your data is used to provide the service itself, not to train foundation models.',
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
