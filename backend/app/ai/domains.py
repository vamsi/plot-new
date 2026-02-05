"""
Domain Adapters
===============
Expert knowledge injected into plan generation by domain.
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
            lines.append("\nCOMMON MISTAKES (design cards to prevent these):")
            for p in self.pitfalls:
                lines.append(f"- {p}")

        return "\n".join(lines)


# =============================================================================
# ADAPTERS
# =============================================================================

_ADAPTERS: dict[str, DomainAdapter] = {}


def _register(adapter: DomainAdapter):
    _ADAPTERS[adapter.domain] = adapter


_register(DomainAdapter(
    name="Wedding Planning",
    domain="event.wedding",
    knowledge=[
        "Popular venues require 12-18 month advance booking for peak season",
        "October is peak wedding season — premium pricing (+30-50%)",
        "Many venues have noise ordinances ending outdoor events at 10pm",
        "Shuttle transportation from nearby cities costs $2,800-4,500 for 100-150 guests",
        "Wildfire/smoke risk in California Aug-Nov requires indoor backup plan",
        "Caterer tastings should be scheduled 8-10 months before",
        "Golden hour for photography varies by season — plan ceremony timing around it",
        "Vendor tips add 15-20% to total vendor costs",
        "Invitation suites need 8-10 weeks for printing and assembly",
        "Final headcount to caterer usually due 2 weeks before event",
    ],
    expected_groups=[
        "Venue & Logistics", "Vendors & Services", "Design & Stationery",
        "Guest Management", "Week-of Preparation", "Day-of Execution",
    ],
    common_misses=[
        "Wedding insurance", "Vendor tips budget", "Hotel room blocks",
        "Day-after brunch", "Marriage license", "Wedding website",
        "Rehearsal dinner", "Emergency kit", "Transportation for wedding party",
    ],
    pitfalls=[
        "Booking venue without checking noise ordinances",
        "Sending invites before confirming venue address",
        "No weather/smoke backup plan for outdoor ceremonies",
        "Underestimating costs by forgetting tips, overtime, taxes",
        "Finalizing seating before RSVP deadline",
    ],
))

_register(DomainAdapter(
    name="Engineering Feature",
    domain="engineering",
    knowledge=[
        "Feature flags enable gradual rollout and instant rollback",
        "Performance baseline before changes, not after",
        "Load test at 2-3x expected peak traffic",
        "Monitoring and alerting setup before launch",
        "Database migrations must be backward-compatible for zero-downtime",
        "Accessibility cheaper to build in than retrofit",
        "Code review turnaround typically 1-2 days",
    ],
    expected_groups=["Design", "Implementation", "Testing", "Documentation", "Launch"],
    common_misses=[
        "Monitoring/alerting for new feature", "API documentation update",
        "Analytics event tracking", "Changelog and release notes",
        "Feature flag cleanup post-launch", "Accessibility audit",
    ],
    pitfalls=[
        "Launching Friday afternoon", "Skipping load testing",
        "No rollback plan", "Testing only happy path",
    ],
))

_register(DomainAdapter(
    name="Engineering Migration",
    domain="engineering.migration",
    knowledge=[
        "Strangler fig pattern preferred over big-bang rewrite",
        "Start with most independent service (least coupled)",
        "Database decomposition is hardest part",
        "Distributed tracing essential before splitting",
        "Feature flags for gradual traffic shifting",
        "Rollback plan required for each service extraction",
        "Monolith-to-microservices typically 6-18 months",
    ],
    expected_groups=[
        "Discovery & Assessment", "Architecture Design", "Infrastructure Setup",
        "Service Extraction", "Data Migration", "Testing & Validation",
        "Traffic Shifting", "Decommission Legacy",
    ],
    common_misses=[
        "Circuit breakers between services", "Distributed tracing setup",
        "Shared library extraction", "API versioning strategy",
        "Rollback procedures per service",
    ],
    pitfalls=[
        "Splitting too small (nano-services)", "Shared database between services",
        "Synchronous inter-service calls", "No circuit breakers",
    ],
))

_register(DomainAdapter(
    name="SOC 2 Compliance",
    domain="compliance.soc2",
    knowledge=[
        "Type I: point-in-time (3-6 months prep)",
        "Type II: observation period 3-12 months required",
        "Security trust criterion is mandatory; others optional",
        "Evidence collection = ~70% of total work",
        "Automation tools (Vanta/Drata) handle 60-70%",
        "Auditor selection 4-6 months before target date",
        "Readiness assessment before formal audit saves ~40% rework",
        "Policies must describe ACTUAL practices, not aspirational",
    ],
    expected_groups=[
        "Scoping & Assessment", "Policy Development", "Technical Controls",
        "Evidence Collection", "Readiness Assessment", "Formal Audit",
        "Post-Certification",
    ],
    common_misses=[
        "Background checks for employees", "Vendor security assessments",
        "Business continuity plan testing", "Security awareness training records",
        "Incident response tabletop exercise", "Data retention policy",
        "Asset inventory",
    ],
    pitfalls=[
        "Starting audit before readiness assessment",
        "Policies that don't match actual practices",
        "Underestimating evidence collection time",
        "Treating compliance as one-time instead of ongoing",
    ],
))

_register(DomainAdapter(
    name="Product Launch",
    domain="product",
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
    name="Marketing Campaign",
    domain="marketing",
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
    name="Personal Project",
    domain="personal",
    knowledge=[
        "Personal projects benefit from smaller, achievable milestones",
        "Schedule buffer for motivation dips",
        "External accountability (sharing progress) increases completion",
        "Break learning goals into practice sessions, not just study",
    ],
    expected_groups=["Research", "Preparation", "Execution", "Review"],
    common_misses=["Budget tracking", "Progress check-ins", "Celebration milestones"],
    pitfalls=["Setting too many goals at once", "No deadlines", "Perfectionism over progress"],
))

_register(DomainAdapter(
    name="Event Planning",
    domain="event",
    knowledge=[
        "Venue capacity must include setup/teardown space, not just seats",
        "Audio/visual setup needs testing the day before, not day of",
        "Food quantities: plan for 1.5x stated appetite (people eat more at events)",
        "Rain/weather contingency is mandatory for outdoor events",
        "Parking and transportation logistics are the most common oversight",
    ],
    expected_groups=[
        "Venue & Logistics", "Program & Content",
        "Vendors & Services", "Promotion", "Day-of Execution",
    ],
    common_misses=[
        "Parking plan", "Emergency/first-aid plan", "Cleanup crew",
        "Extension cords and power strips", "Name badges/check-in process",
    ],
    pitfalls=[
        "Not doing full tech rehearsal", "Underestimating setup time",
        "No point-of-contact list for day-of",
    ],
))


# =============================================================================
# REGISTRY
# =============================================================================

def get_domain_adapter(domain: str) -> DomainAdapter | None:
    """
    Look up domain adapter. Tries exact match, then prefix match.
    "event.wedding" → exact. "engineering.migration" → exact.
    "engineering.api" → falls back to "engineering".
    """
    if domain in _ADAPTERS:
        return _ADAPTERS[domain]

    parts = domain.split(".")
    while parts:
        prefix = ".".join(parts)
        if prefix in _ADAPTERS:
            return _ADAPTERS[prefix]
        parts.pop()

    return None
