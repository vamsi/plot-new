"""
Intent Adapters
===============
Expert knowledge injected into plan generation by intent.
Transforms generic AI output into domain-credible plans.
"""

from dataclasses import dataclass, field


@dataclass
class DomainAdapter:
    name: str
    domain: str
    knowledge: list[str] = field(default_factory=list)
    expected_groups: list[str] = field(default_factory=list)
    common_misses: list[str] = field(default_factory=list)
    pitfalls: list[str] = field(default_factory=list)

    def to_prompt_block(self) -> str:
        """Format as a prompt block for injection into system prompts."""
        lines = ["DOMAIN EXPERTISE (apply this knowledge):"]
        for item in self.knowledge:
            lines.append(f"- {item}")

        if self.expected_groups:
            lines.append(f"\nEXPECTED PHASES for {self.name}:")
            for g in self.expected_groups:
                lines.append(f"- {g}")

        if self.common_misses:
            lines.append("\nCOMMONLY MISSED ITEMS (include if relevant):")
            for m in self.common_misses:
                lines.append(f"- {m}")

        if self.pitfalls:
            lines.append("\nCOMMON MISTAKES (design tasks to prevent these):")
            for p in self.pitfalls:
                lines.append(f"- {p}")

        return "\n".join(lines)


# =============================================================================
# ADAPTERS (keyed by intent)
# =============================================================================

_ADAPTERS: dict[str, DomainAdapter] = {}


def _register(adapter: DomainAdapter):
    _ADAPTERS[adapter.domain] = adapter


_register(DomainAdapter(
    name="Build",
    domain="build",
    knowledge=[
        "Feature flags enable gradual rollout and instant rollback",
        "Performance baseline before changes, not after",
        "Load test at 2-3x expected peak traffic",
        "Monitoring and alerting setup before launch",
        "Database migrations must be backward-compatible for zero-downtime",
        "Accessibility cheaper to build in than retrofit",
        "Code review turnaround typically 1-2 days",
        "Strangler fig pattern preferred over big-bang rewrite for migrations",
        "Start with most independent service (least coupled)",
        "Rollback plan required for each major change",
    ],
    expected_groups=["Design", "Implementation", "Testing", "Documentation", "Launch"],
    common_misses=[
        "Monitoring/alerting for new feature", "API documentation update",
        "Analytics event tracking", "Changelog and release notes",
        "Feature flag cleanup post-launch", "Accessibility audit",
        "Rollback procedures",
    ],
    pitfalls=[
        "Launching Friday afternoon", "Skipping load testing",
        "No rollback plan", "Testing only happy path",
    ],
))

_register(DomainAdapter(
    name="Launch",
    domain="launch",
    knowledge=[
        "Beta testing with real users before public launch",
        "Soft launch to small audience, then scale",
        "Launch day checklist prevents last-minute chaos",
        "Analytics must be set up before launch to measure Day 1",
        "Customer support team needs training on new features",
        "PR/media outreach 2-4 weeks before launch",
    ],
    expected_groups=[
        "Research & Planning", "Design", "Development",
        "Testing & QA", "Marketing & Launch", "Post-Launch",
    ],
    common_misses=[
        "Analytics/tracking setup", "Customer support preparation",
        "Legal review (ToS, privacy)", "Performance benchmarking",
        "Rollback plan", "Post-launch monitoring dashboard",
    ],
    pitfalls=[
        "No beta testing", "Launching without analytics",
        "Forgetting to update help docs", "No post-launch review scheduled",
    ],
))

_register(DomainAdapter(
    name="Campaign",
    domain="campaign",
    knowledge=[
        "A/B test creative before scaling spend",
        "Landing pages need <3 second load time for conversion",
        "UTM parameters on ALL campaign links from day one",
        "Email sequences need 24-48h between touches",
        "Social campaigns need 3-5 content pieces per platform per week",
        "Retargeting audiences need 1000+ users to be effective",
    ],
    expected_groups=[
        "Strategy & Planning", "Content Creation", "Paid Advertising",
        "Email & Automation", "Social Media", "Analytics & Optimization",
    ],
    common_misses=[
        "UTM tracking setup", "Landing page A/B tests",
        "Retargeting pixel installation", "Unsubscribe/compliance (CAN-SPAM/GDPR)",
        "Post-campaign analysis and learnings doc",
    ],
    pitfalls=[
        "Scaling spend before testing creative",
        "No conversion tracking set up",
        "Same content across all platforms (not adapted)",
    ],
))

_register(DomainAdapter(
    name="Pipeline",
    domain="pipeline",
    knowledge=[
        "Define clear stage gates with entry/exit criteria",
        "Track conversion rates between stages to identify bottlenecks",
        "Automate stage transitions where possible to reduce manual errors",
        "SLA per stage prevents items from stalling",
        "Regular pipeline reviews catch blockages early",
        "Capacity planning prevents overloading any single stage",
    ],
    expected_groups=[
        "Pipeline Design", "Stage Definition", "Automation & Tooling",
        "Metrics & Reporting", "Optimization",
    ],
    common_misses=[
        "Handoff documentation between stages", "Escalation procedures",
        "Pipeline health dashboard", "Capacity limits per stage",
    ],
    pitfalls=[
        "Too many stages (over-processing)", "No stage-level SLAs",
        "Missing feedback loops", "No owner per stage",
    ],
))

_register(DomainAdapter(
    name="Roadmap",
    domain="roadmap",
    knowledge=[
        "Quarterly themes are more useful than fixed feature lists",
        "Prioritize outcomes over outputs",
        "Include discovery/research time in roadmap",
        "Dependencies across teams must be explicitly mapped",
        "Build in buffer for unplanned work (typically 20-30%)",
        "Communicate roadmap changes proactively to stakeholders",
    ],
    expected_groups=[
        "Vision & Strategy", "Discovery & Research", "Prioritization",
        "Milestone Planning", "Communication & Alignment", "Review & Iteration",
    ],
    common_misses=[
        "Stakeholder alignment sessions", "Dependency mapping across teams",
        "Success metrics per milestone", "Quarterly review cadence",
    ],
    pitfalls=[
        "Treating roadmap as a commitment vs a plan",
        "No buffer for unplanned work",
        "Feature-driven instead of outcome-driven",
    ],
))

_register(DomainAdapter(
    name="Operations",
    domain="ops",
    knowledge=[
        "Runbooks and checklists reduce human error in repeatable processes",
        "SOC 2 Type I: point-in-time (3-6 months prep)",
        "SOC 2 Type II: observation period 3-12 months required",
        "Evidence collection = ~70% of compliance work",
        "Automation tools (Vanta/Drata) handle 60-70% of compliance",
        "Policies must describe ACTUAL practices, not aspirational",
        "Onboarding checklists improve new hire ramp time by 30-50%",
    ],
    expected_groups=[
        "Process Design", "Documentation", "Tooling & Automation",
        "Training", "Monitoring & Compliance", "Continuous Improvement",
    ],
    common_misses=[
        "Background checks for employees", "Vendor security assessments",
        "Business continuity plan testing", "Security awareness training records",
        "Incident response tabletop exercise", "Data retention policy",
    ],
    pitfalls=[
        "Treating compliance as one-time instead of ongoing",
        "Policies that don't match actual practices",
        "No owner for each process", "Skipping readiness assessments",
    ],
))

_register(DomainAdapter(
    name="Event",
    domain="event",
    knowledge=[
        "Venue capacity must include setup/teardown space, not just seats",
        "Audio/visual setup needs testing the day before, not day of",
        "Food quantities: plan for 1.5x stated appetite (people eat more at events)",
        "Rain/weather contingency is mandatory for outdoor events",
        "Parking and transportation logistics are the most common oversight",
        "Popular venues require 12-18 month advance booking for peak season",
        "Vendor tips add 15-20% to total vendor costs",
        "Final headcount to caterer usually due 2 weeks before event",
    ],
    expected_groups=[
        "Venue & Logistics", "Program & Content",
        "Vendors & Services", "Guest Management",
        "Promotion", "Day-of Execution",
    ],
    common_misses=[
        "Parking plan", "Emergency/first-aid plan", "Cleanup crew",
        "Extension cords and power strips", "Name badges/check-in process",
        "Wedding insurance", "Hotel room blocks", "Marriage license",
    ],
    pitfalls=[
        "Not doing full tech rehearsal", "Underestimating setup time",
        "No point-of-contact list for day-of",
        "Booking venue without checking noise ordinances",
    ],
))

_register(DomainAdapter(
    name="Create",
    domain="create",
    knowledge=[
        "Creative work benefits from deadlines, even artificial ones",
        "First drafts should prioritize completeness over quality",
        "Feedback loops with target audience improve final output",
        "Publishing/distribution planning should start early, not after creation",
        "Batch similar tasks (all research, then all writing) for flow",
        "Set word/page/hour targets per session to maintain momentum",
    ],
    expected_groups=[
        "Research & Ideation", "Outline & Structure", "Creation",
        "Editing & Refinement", "Publishing & Distribution",
    ],
    common_misses=[
        "Beta readers or reviewers", "Distribution/marketing plan",
        "Legal review (copyright, licensing)", "Backup and version control",
    ],
    pitfalls=[
        "Perfectionism on first draft", "No deadline for completion",
        "Skipping the outline phase", "Not getting external feedback",
    ],
))

_register(DomainAdapter(
    name="Learn",
    domain="learn",
    knowledge=[
        "Spaced repetition is more effective than cramming",
        "Active recall (testing yourself) beats passive re-reading",
        "Teaching others is the most effective way to solidify knowledge",
        "Break learning into practice sessions, not just study",
        "Set specific, measurable milestones (not 'learn Python' but 'build a CLI tool')",
        "Interleaving topics improves long-term retention",
    ],
    expected_groups=[
        "Foundation & Resources", "Core Learning", "Practice & Projects",
        "Assessment & Review",
    ],
    common_misses=[
        "Practice projects", "Progress assessments",
        "Community or mentor connection", "Review/revision schedule",
    ],
    pitfalls=[
        "Tutorial hell (consuming without doing)",
        "No measurable milestones", "Skipping fundamentals",
        "Not scheduling regular practice",
    ],
))

_register(DomainAdapter(
    name="Research",
    domain="research",
    knowledge=[
        "Define evaluation criteria BEFORE researching options to avoid confirmation bias",
        "Weighted scoring matrices make subjective comparisons more objective",
        "Primary research (interviews, surveys) is more actionable than secondary research alone",
        "Always document methodology so findings are reproducible and defensible",
        "Compare at least 3 options — 2 creates a false binary, 5+ creates decision paralysis",
        "Total Cost of Ownership (TCO) matters more than sticker price for tool/vendor decisions",
        "SWOT analysis (Strengths, Weaknesses, Opportunities, Threats) structures strategic analysis",
        "Separate must-have criteria from nice-to-have to simplify final decisions",
        "Include a 'do nothing' or 'status quo' option as a baseline for comparison",
    ],
    expected_groups=[
        "Define Criteria", "Research & Data Collection", "Analysis & Comparison",
        "Synthesis & Recommendation", "Validation",
    ],
    common_misses=[
        "Defining success criteria upfront", "Stakeholder input on evaluation weights",
        "Hidden costs and switching costs", "Reference checks or case studies",
        "Risk assessment per option", "Implementation effort comparison",
    ],
    pitfalls=[
        "Anchoring on the first option researched",
        "Comparing features without weighting by importance",
        "Not testing with real-world scenarios (POC/pilot)",
        "Analysis paralysis — setting a decision deadline",
    ],
))

_register(DomainAdapter(
    name="Travel",
    domain="travel",
    knowledge=[
        "Book flights 6-8 weeks ahead for domestic, 8-12 weeks for international (optimal pricing)",
        "Hotels in major cities: book 4-8 weeks ahead; popular destinations in peak season: 3-6 months",
        "Passport renewal takes 6-8 weeks (expedited: 2-3 weeks for extra fee)",
        "Visa processing varies: ESTA (US) is instant, Schengen visa takes 2-4 weeks, India/China 1-2 weeks",
        "Transit cards save time and money: Suica/Pasmo (Japan), Oyster (London), Navigo (Paris), T-money (Seoul)",
        "Pack for weather AND walking — comfortable shoes are the most-forgotten essential",
        "Travel insurance should cover medical evacuation (especially for remote destinations)",
        "Time zones: schedule first day light; avoid booking early activities after long-haul flights",
        "Local SIM cards or eSIMs are cheaper than international roaming (buy at airport or order ahead)",
        "Currency: notify your bank before travel; withdraw local currency at ATMs, avoid airport exchange",
        "Shoulder season (just before/after peak) offers 30-50% savings with similar weather",
    ],
    expected_groups=[
        "Pre-Trip Planning", "Booking & Reservations",
        "Packing & Preparation", "Daily Itinerary",
        "Budget & Finances",
    ],
    common_misses=[
        "Travel insurance purchase", "Passport/visa validity check",
        "Bank/card travel notifications", "Phone plan / eSIM setup",
        "Copies of important documents", "Airport transfer booking",
        "Restaurant reservations for popular spots", "Activity/attraction pre-booking",
        "Packing list", "Emergency contacts at destination",
    ],
    pitfalls=[
        "Overbooking activities — leave buffer for rest and spontaneity",
        "Not checking visa requirements early enough",
        "Booking non-refundable before confirming all dates",
        "Ignoring jet lag when planning first-day activities",
        "Forgetting to check if attractions are closed on certain days",
    ],
))

_register(DomainAdapter(
    name="Personal",
    domain="personal",
    knowledge=[
        "Personal projects benefit from smaller, achievable milestones",
        "Schedule buffer for motivation dips",
        "External accountability (sharing progress) increases completion",
        "Break goals into weekly actionable steps",
        "Track habits and progress visually for motivation",
    ],
    expected_groups=["Research", "Preparation", "Execution", "Review"],
    common_misses=["Budget tracking", "Progress check-ins", "Celebration milestones"],
    pitfalls=["Setting too many goals at once", "No deadlines", "Perfectionism over progress"],
))


# =============================================================================
# REGISTRY
# =============================================================================

def get_intent_adapter(intent: str) -> DomainAdapter | None:
    """Look up intent adapter by intent key."""
    return _ADAPTERS.get(intent)
