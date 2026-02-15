# Plot: Strategic Product Analysis

## First, What You've Built Well

Before I tear things apart, I want to acknowledge: the **core AI generation pipeline is genuinely impressive**. Seven specialized agents, domain expertise injection for 10 intent types, 8 output shapes, parallel enrichment, dependency DAG scheduling with critical path analysis, phase confirmation mid-generation - this is not a toy. The architecture is clean (plan-first, dependency injection, flat URLs), and the multi-view system (Board, List, Calendar, Timeline, Grid, Overview) is comprehensive. You have a real product here.

But having a good engine doesn't make a winning car. Here's what I'd do:

---

## Part 1: The Existential Problem - The Execution Gap

**This is the single most important thing I'd fix.** It dwarfs everything else.

Plot is exceptional at *creating* plans. But it's terrible at helping people *execute* them. And execution is where 90% of the value lives.

Here's what happens today: A user types "plan a product launch for my SaaS app." They get a beautiful 30-card plan with phases, dependencies, timelines, budgets. It feels magical. Then they close the tab and come back two days later. The plan is exactly where they left it. No reminder that "Set up analytics tracking" was due yesterday. No nudge that they've been stuck on "Design landing page" for 4 days. No summary of what they accomplished this week. The plan slowly becomes stale, and the user never comes back.

**This is how every planning tool dies.** Not from bad planning, but from zero execution support.

### What's missing for execution:

1. **"My Day" / Focus View** - Show me just the 3-5 things I should work on today, ordered by priority and due date. This should be the default homepage for returning users, not a prompt box.

2. **Notifications & Reminders** - Due date approaching (1 day before), task overdue, blocked task unblocked. Email digest at minimum. Push notifications eventually.

3. **Status Automation** - When all cards in a phase are done, auto-mark phase complete. When a card moves to "done," auto-update plan progress. When a blocking card completes, notify the blocked card's assignee.

4. **Progress Reports** - Weekly email: "Here's what you completed, here's what's coming up, here's what's overdue." Even if it's just an automated summary, it keeps users engaged.

5. **Recurring Tasks** - Most real-world plans have recurring elements (weekly standups, daily check-ins, monthly reviews). Your Phase model has `recurrence` and `time_of_day` fields but nothing uses them.

6. **Time Tracking** - Even lightweight "how long did this actually take?" vs. the AI estimate. Creates accountability and improves future estimates.

**My recommendation:** Drop everything else for 4-6 weeks and build the execution layer. This is the difference between a "cool demo" and a "product I can't live without."

---

## Part 2: Features I'd Add (in priority order)

### P0 - Must Have (Next 2 months)

**A. Card Comments / Activity Feed**
You have a `CardActivity` model with activity types (created, updated, status_changed, comment_added) - but there's no actual comment endpoint. Nobody can discuss work. Collaboration without comments is like Slack without messages. Users need to be able to:
- Leave comments on cards
- See a visible activity feed (who changed what, when)
- @mention collaborators

**B. AI That Takes Actions**
Right now, when you chat with the AI in the agent sidecar, it can *suggest* things, and the plan-level chat can surgically add/modify/remove cards. But the card-level chat is just conversation. It should be able to:
- Create subtasks from conversation
- Update card status/priority/due date based on conversation
- Generate and attach documents without leaving the chat
- "Schedule this for next Tuesday" → actually updates the due date

The AI needs to be an *agent*, not just a *chatbot*.

**C. Global Search**
There's a search filter per-view, but no global search across all plans and cards. When you have 10+ plans with hundreds of cards, you need to find "that landing page task from the product launch plan" fast. The `overview_text` field already exists for full-text search - extend it.

**D. Export**
Users cannot get their data out. No PDF export, no CSV, no Markdown, no iCal. This is a trust killer - people won't commit to a tool that locks their data in. At minimum:
- CSV export of cards (for spreadsheet people)
- PDF export of the plan (for stakeholder presentations)
- iCal export of due dates (for calendar people)

### P1 - Important (Months 2-4)

**E. Calendar Integration**
Due dates exist but live in a vacuum. Sync to Google Calendar / Apple Calendar so tasks show up where people actually manage their time. The Calendar view exists in the app, but nobody opens Plot to check their calendar - they open Google Calendar.

**F. Smart Re-Scheduling**
When a task slips, everything downstream should automatically adjust. You have the DAG. You have the scheduler. You have the critical path. Connect them: "Task X is now 3 days late → recalculate all dependent due dates → notify affected assignees." This is where your sophisticated backend infrastructure actually delivers user value.

**G. Template Marketplace / Community Plans**
Templates are hardcoded in the frontend (24 templates defined in `templates-page.tsx`). This doesn't scale. Let users:
- Save any plan as a template
- Publish templates publicly
- Fork other users' plans
- Rate/review templates

This creates a network effect. More templates → more users → more templates. Every planning tool that succeeded had this (Notion templates, Asana templates, Trello boards).

**H. Proactive AI Insights**
The `plan_score` and `ai_insights` fields are only populated during generation. They should be *living* data:
- "Your plan is 40% complete but you're 60% through the timeline - you're behind"
- "3 tasks have been blocked for over a week - here's what's causing the bottleneck"
- "Based on your completion velocity, you'll finish 2 weeks late"
- Weekly AI-written progress summary

### P2 - Nice to Have (Months 4-6)

**I. Real-Time Collaboration (WebSocket)**
Two people editing the same plan will overwrite each other right now. For solo users and small teams this is fine initially, but for the Team/Enterprise pricing tier you're advertising, this is table stakes. CRDT or OT-based real-time sync for card properties and the overview document.

**J. Integrations**
- Slack notifications ("Card X is due tomorrow")
- Import from Trello/Asana/Notion (migration path for new users)
- Zapier/Make webhooks (extensibility without building every integration)

**K. Mobile Experience**
Either a PWA or a proper mobile view. The current sidebar-heavy layout (agent sidecar + main view + inline card detail) doesn't work on phones. At minimum, a mobile-optimized "My Day" view.

---

## Part 3: What I'd Change

### 1. The Homepage for Returning Users

Right now, authenticated users land on a page with a big prompt textarea and 4 recent plans. This optimizes for *creation*. But most sessions are *execution* sessions - users coming back to work on existing plans.

**Change:** Make the default homepage a "My Day" dashboard:
- Today's tasks (due today + overdue)
- In-progress cards across all plans
- Upcoming deadlines this week
- Quick links to recent plans

Keep the "New Plan" prompt easily accessible (maybe a prominent button or Cmd+N), but don't make it the hero element. Creation is a 1% event. Execution is a 99% event.

### 2. The Generation Experience

The generation sidecar with chat-style narration and live board preview is good. But it could be *great*:

- **Show the AI's reasoning**, not just "Creating cards..." Show: "I'm organizing this into 4 phases: Research, Design, Development, Launch. Research comes first because you mentioned needing market validation."
- **Let users intervene mid-generation**, not just at phase confirmation. "Actually, skip the Design phase, we already have mockups."
- **Better phase confirmation UX** - The current chat-style confirmation works but feels like talking to a wall. Show the phases as draggable cards that users can reorder, rename, or delete before confirming.

### 3. Onboarding Data Actually Used

You collect valuable onboarding data (role, company, company_size, use_case) but it doesn't influence anything. This data should:
- Pre-select relevant templates on the homepage
- Influence AI generation defaults (a solo founder gets simpler plans than a 50-person team)
- Customize the intent categories shown (a marketer sees Campaign/Pipeline first, a developer sees Build/Roadmap first)
- Set default complexity based on company size

### 4. The Insights Panel

The right-sidebar insights panel has good data (plan score, progress, budget, risks, phase breakdown) but it's an afterthought toggle. For plans with budgets, the budget tracking should be front-and-center. For plans with timelines, the critical path should be visible.

**Change:** Make insights contextual and prominent:
- When viewing Board view, show phase-level progress at the top of each column
- When viewing Timeline view, highlight the critical path in red
- When viewing any view with a budget plan, show a budget bar in the header
- Send weekly insight emails: "Your Marketing Campaign is 65% complete and under budget"

### 5. Attachment System

The attachment types (spreadsheet, document, checklist, email, visual, code) are well-thought-out, but the generated content is often generic. The bigger issue: **attachments are orphaned content**. They're generated, viewed once, and forgotten.

**Change:** Make attachments *living documents*:
- Spreadsheet attachments should be editable inline (basic cell editing)
- Checklist attachments should sync with card checklists
- Document attachments should be version-tracked (you have AttachmentVersions model but it's unused)
- Show a plan-wide "Documents" tab alongside views, so all generated content is discoverable

### 6. Share Experience

The share page is read-only, which is correct. But it's also *dead*. A shared plan should feel alive:
- Show real-time progress (last updated timestamp, completion bar)
- Allow viewers to leave comments (even without an account - just email verification)
- Embed support (iframe a plan view in a website/Notion page)
- Password-protected shares for sensitive plans

### 7. The Pricing Page Promise vs. Reality

Your pricing page advertises:
- Free: 3 plans, basic AI
- Pro ($12/mo): Unlimited plans, advanced AI, custom templates, priority support, export
- Team ($29/mo): Collaboration, workspaces, admin controls, SSO, analytics

None of this is enforced. No usage limits, no billing, no feature gating. This is fine for beta, but it creates a trust problem - users see a pricing page for features that don't work. Either:
- Remove the pricing page until billing is real
- Or add a "Currently free during beta" banner

---

## Part 4: What I'd Remove or Resolve

### 1. The Workspace Zombie

The `Workspace` model, `UserWorkspace` membership, `workspaces.py` endpoints, and workspace-related frontend code are alive but serving almost no purpose. Plans are plan-first now. The workspace routes still work, the frontend still has workspace selection in the sidebar, but it's architectural debt.

**Decision:** Either:
- **Kill it** - Remove the workspace model, endpoints, and all references. When you need teams, build Spaces fresh (as CLAUDE.md says).
- **Or ship Spaces now** - If team features are critical for monetization, build the `Space` model properly.

Don't leave it in limbo. It confuses the codebase and makes every new feature wonder "should this be workspace-scoped?"

### 2. Legacy Password Authentication

`POST /auth/login` exists (hidden from docs) with full bcrypt password hashing, strength validation (uppercase, lowercase, digit, special char, common password blacklist). You committed to passwordless. Remove the dead code:
- The login endpoint
- Password hashing utilities
- Password validation rules
- The `hashed_password` column (or just stop populating it)

### 3. The Asset Model

`Asset` model exists with filename, mime_type, file_size, storage_path, url, thumbnail_url. But there's no upload endpoint. No frontend integration. It's a promise of file uploads that was never delivered. Either:
- Build the upload feature (it would enhance attachments significantly)
- Or remove the model to avoid confusion

### 4. LLM Prompt Templates Table

`LLMPromptTemplate` model in the database (name, slug, system_prompt, user_prompt_template, model, temperature, max_tokens, category, variables). All prompts are hardcoded in `prompts.py`. This table is unused. Remove it unless you plan to build a prompt management UI.

### 5. Title Generator Service

`services/title_generator.py` is a template-based title generator using random.choice on patterns like "{topic} Master Plan." The AI router agent already generates titles. This service is likely dead code or a fallback that produces worse results than the AI. Remove it and use the AI-generated title exclusively.

### 6. Sample Cards Service

Generates "realistic sample cards" but the AI pipeline generates real cards. Unless this is used as a fallback when AI fails, it's dead code.

---

## Part 5: The Big Picture - What Makes Plot Win

If I'm CEO, here's my thesis:

**The market doesn't need another project management tool.** Asana, Linear, Monday, Notion, Trello - they're all fine at *managing* work. What none of them do well is **getting from zero to a plan**. That blank page problem. "I need to launch a product but I don't even know all the things I need to do."

Plot's killer feature is: **describe what you want → get a complete, expert-quality plan in 90 seconds.** The AI doesn't just list tasks - it knows that a product launch needs analytics tracking, that a wedding needs parking logistics, that SOC 2 compliance takes 3-6 months. Domain expertise at scale.

But the trap is becoming another project management tool that happens to have an AI generator. That's a feature, not a product.

**The winning strategy:**

1. **Own the "0 to 1" moment** - Make the generation experience so magical that people share it. "Look at this plan it made for my startup in 60 seconds." This is your viral loop.

2. **Be the AI co-pilot, not the project manager** - Don't try to out-feature Asana on task management. Instead, be the AI that *keeps planning alongside you*. Tasks are slipping? AI re-plans. New requirement? AI adjusts the plan. Weekly check-in? AI writes the status report.

3. **Export to everything** - Let users generate plans in Plot and then export to their tool of choice (Asana, Notion, Linear, Google Sheets). This sounds counterintuitive, but it makes Plot the *starting point* for every project, not a replacement for their existing tools.

4. **Then trap them with execution** - Once they realize Plot's AI makes their execution better too (proactive insights, smart rescheduling, progress reports), they'll stop exporting and stay.

The sequence matters: **Magic generation → Viral sharing → Export everywhere → Sticky execution.**

---

## Summary Prioritization

| Priority | What | Why | Effort |
|----------|------|-----|--------|
| **P0** | Execution layer (My Day, reminders, automation) | Users create plans then abandon them | Large |
| **P0** | Card comments + activity feed | Collaboration is silent without this | Medium |
| **P0** | AI that takes actions (not just chats) | Chat without actions = useless | Medium |
| **P1** | Export (PDF, CSV, iCal) | Trust killer without it | Medium |
| **P1** | Smart re-scheduling on delays | Leverages your existing DAG infrastructure | Medium |
| **P1** | Homepage → "My Day" for returning users | 99% of sessions are execution, not creation | Small |
| **P1** | Global search | Essential at scale | Small |
| **P1** | Proactive AI insights (living, not static) | Differentiator vs. dumb PM tools | Medium |
| **P2** | Template marketplace | Network effect / growth | Large |
| **P2** | Calendar integration (Google/Apple) | Tasks need to live where users are | Medium |
| **P2** | Real-time collaboration (WebSocket) | Required for Team tier | Large |
| **P2** | Mobile PWA | Required for broad adoption | Large |
| **Clean** | Remove workspace zombie | Reduces confusion | Small |
| **Clean** | Remove legacy password auth | Dead code | Small |
| **Clean** | Remove Asset model / LLM templates table | Unused models | Tiny |

The core insight: **You've built the best AI plan generator I've seen. Now build the best AI plan executor.** That's the gap between a demo and a business.
